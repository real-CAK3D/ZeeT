package com.cak3d.zeet.net

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.annotation.RequiresApi
import com.cak3d.zeet.R
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import com.google.android.gms.nearby.connection.Strategy
import org.json.JSONObject
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap

/** ZeeT Net: keeps Bluetooth (and Wi-Fi Direct, via Google's Nearby Connections) running while it's on,
 *  links up with every ZeeT phone in range, and passes packets along so messages can hop phone to phone.
 *
 *  Packet: 'Z' 1 type ttl hops | 16-byte id | body
 *   HELLO (1): 32 x 4-byte tags. A gang member finds their own tag in the list; to anyone else it's random bytes.
 *   MSG   (2): 4-byte tag for the receiver | AES-GCM sealed {from, text, at}. Phones in between can't read it. */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class NetService : Service() {
  companion object {
    const val SERVICE_ID = "com.cak3d.zeet.net"
    const val STOP = "com.cak3d.zeet.net.STOP"
    const val RELOAD = "com.cak3d.zeet.net.RELOAD"
    const val T_HELLO: Byte = 1
    const val T_MSG: Byte = 2
    /** 'from' for packets that came down the internet bridge */
    const val NET = "net"
    @Volatile var running = false
    @Volatile var instance: NetService? = null
    /** last time this phone passed messages through the internet bridge (0 = never / no internet) */
    @Volatile var lastBridge = 0L
    /** phones linked right now */
    val links = ConcurrentHashMap<String, String>()
    /** gang member id -> (last seen ms, hops away) */
    val near = ConcurrentHashMap<String, Pair<Long, Int>>()
    var onChange: (() -> Unit)? = null
    private val main = Handler(Looper.getMainLooper())
    fun changed() { main.post { onChange?.invoke() } }
    fun isNear(id: String) = near[id]?.let { System.currentTimeMillis() - it.first < 50_000 } == true
  }

  private lateinit var client: ConnectionsClient
  private val myName = NetCrypto.b64(NetCrypto.random(6))
  private var gang: List<Friend> = emptyList()
  private var meId = ""
  private val seen = object : LinkedHashMap<String, Boolean>(4000, .75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Boolean>?) = size > 4000 }
  /** messages we carry for others, so they can reach someone who walks into range later (6 hours) */
  private val carry = ArrayDeque<Pair<Long, ByteArray>>()
  private val loop = Handler(Looper.getMainLooper())
  private var lastLink = 0L
  /** locked message packets waiting to go up through the internet bridge */
  private val upQueue = ArrayDeque<Pair<String, ByteArray>>()
  private var ticks = 0
  private fun enqueueUp(id: ByteArray, b: ByteArray) = synchronized(upQueue) { upQueue.addLast(NetCrypto.b64(id) to b); while (upQueue.size > 500) upQueue.removeFirst() }

  /** the internet bridge: send up what we carry, bring down what others carried, and pass it on over Bluetooth */
  private fun bridge() {
    val key = NetStore.relayKey(this) ?: return
    if (!NetStore.bridge(this)) return
    Thread {
      try {
        val batch = synchronized(upQueue) { (0 until minOf(100, upQueue.size)).map { upQueue.removeFirst() } }
        if (batch.isNotEmpty()) try {
          com.cak3d.zeet.Api.rpc("zt_net_up", JSONObject().put("p_key", key)
            .put("p_ids", org.json.JSONArray(batch.map { it.first })).put("p_pkts", org.json.JSONArray(batch.map { NetCrypto.b64(it.second) })))
        } catch (e: Exception) { synchronized(upQueue) { batch.reversed().forEach { upQueue.addFirst(it) } }; throw e }
        val down = org.json.JSONArray(com.cak3d.zeet.Api.rpc("zt_net_down", JSONObject().put("p_key", key).put("p_after", NetStore.lastDown(this) ?: JSONObject.NULL)))
        var last: String? = null
        for (i in 0 until down.length()) {
          val o = down.getJSONObject(i)
          last = o.getString("at")
          val b = try { NetCrypto.unb64(o.getString("pkt")) } catch (_: Exception) { continue }
          if (b.size > 4 && b[3] < 3) b[3] = 3 // fresh hops so it can spread over Bluetooth here
          loop.post { handle(b, NET) }
        }
        last?.let { NetStore.setLastDown(this, it) }
        lastBridge = System.currentTimeMillis()
        changed()
      } catch (_: Exception) { /* no internet right now: try again next time */ }
    }.start()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    channels(this)
    startForeground(1, status(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    client = Nearby.getConnectionsClient(this)
    load()
    running = true
    instance = this
    lastLink = System.currentTimeMillis()
    begin()
    loop.post(tick)
    changed()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      STOP -> { NetStore.setOn(this, false); stopSelf() }
      RELOAD -> load()
    }
    return START_STICKY
  }

  override fun onDestroy() {
    loop.removeCallbacksAndMessages(null)
    try { client.stopAdvertising(); client.stopDiscovery(); client.stopAllEndpoints() } catch (_: Exception) {}
    running = false
    instance = null
    links.clear(); near.clear()
    changed()
    super.onDestroy()
  }

  private fun load() {
    meId = NetStore.meId(this) ?: ""
    val me = NetCrypto.identity(this)
    gang = NetStore.gang(this).onEach { f ->
      try {
        val pair = NetCrypto.pairKey(me, meId, f.pub, f.id)
        f.tagKey = NetCrypto.hmac(pair, "tag".toByteArray())
        f.encKey = NetCrypto.hmac(pair, "enc".toByteArray())
      } catch (_: Exception) {}
    }.filter { it.tagKey.isNotEmpty() }
  }

  private fun begin() {
    val adv = AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build()
    client.startAdvertising(myName, SERVICE_ID, life, adv)
    client.startDiscovery(SERVICE_ID, found, DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build())
  }

  private val tick = object : Runnable {
    override fun run() {
      hello()
      if (ticks++ % 4 == 0) bridge() // about once a minute
      val now = System.currentTimeMillis()
      synchronized(carry) { while (carry.isNotEmpty() && now - carry.first().first > 6 * 3600_000) carry.removeFirst() }
      if (links.isEmpty() && now - lastLink > 90_000) { // nobody for a while: start looking again from scratch
        try { client.stopDiscovery(); client.stopAdvertising() } catch (_: Exception) {}
        begin(); lastLink = now
      }
      changed()
      loop.postDelayed(this, 15_000)
    }
  }

  private val found = object : EndpointDiscoveryCallback() {
    override fun onEndpointFound(id: String, info: DiscoveredEndpointInfo) {
      if (info.serviceId != SERVICE_ID || links.containsKey(id)) return
      // one side asks, so two phones don't both ask at once; the other side asks too if nothing happened in 8 s
      if (myName < info.endpointName) client.requestConnection(myName, id, life)
      else loop.postDelayed({ if (!links.containsKey(id)) client.requestConnection(myName, id, life) }, 8_000)
    }
    override fun onEndpointLost(id: String) {}
  }

  private val life = object : ConnectionLifecycleCallback() {
    override fun onConnectionInitiated(id: String, info: ConnectionInfo) { client.acceptConnection(id, payloads) }
    override fun onConnectionResult(id: String, r: ConnectionResolution) {
      if (!r.status.isSuccess) return
      links[id] = id; lastLink = System.currentTimeMillis()
      hello(id)
      synchronized(carry) { carry.forEach { send(id, it.second) } }
      startForeground(1, status(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
      changed()
    }
    override fun onDisconnected(id: String) {
      links.remove(id)
      startForeground(1, status(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
      changed()
    }
  }

  private val payloads = object : PayloadCallback() {
    override fun onPayloadReceived(from: String, p: Payload) { p.asBytes()?.let { handle(it, from) } }
    override fun onPayloadTransferUpdate(from: String, u: PayloadTransferUpdate) {}
  }

  private fun send(to: String, b: ByteArray) { try { client.sendPayload(to, Payload.fromBytes(b)) } catch (_: Exception) {} }
  private fun spread(b: ByteArray, except: String? = null) = links.keys.filter { it != except }.forEach { send(it, b) }

  private fun packet(type: Byte, ttl: Int, id: ByteArray, body: ByteArray): ByteArray =
    ByteBuffer.allocate(5 + 16 + body.size).put('Z'.code.toByte()).put(1).put(type).put(ttl.toByte()).put(0).put(id).put(body).array()

  private fun firstSeen(id: ByteArray): Boolean = synchronized(seen) { seen.put(NetCrypto.b64(id), true) == null }

  private fun hello(only: String? = null) {
    if (links.isEmpty()) return
    val id = NetCrypto.random(16)
    firstSeen(id)
    val body = ByteBuffer.allocate(32 * 4)
    gang.take(32).shuffled().forEach { body.put(NetCrypto.tag(it.tagKey, T_HELLO, id)) }
    while (body.hasRemaining()) body.put(NetCrypto.random(4))
    val b = packet(T_HELLO, 3, id, body.array())
    if (only != null) send(only, b) else spread(b)
  }

  private fun handle(b: ByteArray, from: String) {
    if (b.size < 21 || b[0] != 'Z'.code.toByte() || b[1] != 1.toByte()) return
    val type = b[2]; val ttl = b[3].toInt(); val hops = b[4].toInt()
    val id = b.copyOfRange(5, 21)
    if (!firstSeen(id)) return
    val body = b.copyOfRange(21, b.size)
    var mine = false
    if (type == T_HELLO && body.size == 128) {
      for (f in gang) {
        val t = NetCrypto.tag(f.tagKey, T_HELLO, id)
        if ((0 until 32).any { i -> body.copyOfRange(i * 4, i * 4 + 4).contentEquals(t) }) near[f.id] = System.currentTimeMillis() to hops + 1
      }
      changed()
    } else if (type == T_MSG && body.size > 4 + 12 + 16) {
      val t = body.copyOfRange(0, 4)
      for (f in gang) {
        if (!NetCrypto.tag(f.tagKey, T_MSG, id).contentEquals(t)) continue
        val plain = NetCrypto.open(f.encKey, id, body.copyOfRange(4, body.size)) ?: continue
        val j = JSONObject(String(plain))
        if (j.optString("f") != f.id) continue
        mine = true
        NetStore.add(this, f.id, Msg(NetCrypto.b64(id), false, j.optString("t").take(2000), j.optLong("a", System.currentTimeMillis())))
        if (from != NET) near[f.id] = System.currentTimeMillis() to hops + 1 // over the internet isn't 'nearby'
        notifyMsg(f, j.optString("t"))
        changed()
      }
    }
    // not for us: pass it on (a few hops at most), and carry messages for later
    if (!mine && ttl > 1) {
      val next = b.copyOf().also { it[3] = (ttl - 1).toByte(); it[4] = (hops + 1).toByte() }
      spread(next, from)
      if (type == T_MSG) synchronized(carry) { carry.addLast(System.currentTimeMillis() to next); while (carry.size > 300) carry.removeFirst() }
      if (type == T_MSG && from != NET) enqueueUp(id, next)
    }
  }

  /** send a message to a gang member: it goes to every linked phone and hops on from there */
  fun sendTo(friendId: String, text: String): Boolean {
    val f = gang.firstOrNull { it.id == friendId } ?: return false
    val id = NetCrypto.random(16)
    firstSeen(id)
    val now = System.currentTimeMillis()
    val sealed = NetCrypto.seal(f.encKey, id, JSONObject().put("f", meId).put("t", text).put("a", now).toString().toByteArray())
    val b = packet(T_MSG, 6, id, NetCrypto.tag(f.tagKey, T_MSG, id) + sealed)
    synchronized(carry) { carry.addLast(now to b) }
    spread(b)
    enqueueUp(id, b)
    bridge() // try the internet right away too
    NetStore.add(this, f.id, Msg(NetCrypto.b64(id), true, text, now))
    changed()
    return true
  }

  private fun status(): Notification {
    val open = PendingIntent.getActivity(this, 0, Intent(this, NetActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    val stop = PendingIntent.getService(this, 1, Intent(this, NetService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
    val n = links.size
    return Notification.Builder(this, "zeetnet")
      .setSmallIcon(R.drawable.ic_notify).setContentTitle("ZeeT Net is on")
      .setContentText(if (n == 0) "Looking for ZeeT phones nearby" else "Linked to $n ZeeT ${if (n == 1) "phone" else "phones"} nearby")
      .setContentIntent(open).setOngoing(true)
      .addAction(Notification.Action.Builder(null, "Turn off", stop).build()).build()
  }

  private fun notifyMsg(f: Friend, text: String) {
    val open = PendingIntent.getActivity(this, f.id.hashCode(), Intent(this, NetActivity::class.java).putExtra("friend", f.id), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val n = Notification.Builder(this, "zeetnet_msg").setSmallIcon(R.drawable.ic_notify)
      .setContentTitle("${f.name} · ZeeT Net").setContentText(text).setContentIntent(open).setAutoCancel(true).build()
    getSystemService(NotificationManager::class.java).notify(f.id.hashCode(), n)
  }
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
fun channels(ctx: Context) {
  val nm = ctx.getSystemService(NotificationManager::class.java)
  nm.createNotificationChannel(NotificationChannel("zeetnet", "ZeeT Net running", NotificationManager.IMPORTANCE_LOW))
  nm.createNotificationChannel(NotificationChannel("zeetnet_msg", "ZeeT Net messages", NotificationManager.IMPORTANCE_HIGH))
}

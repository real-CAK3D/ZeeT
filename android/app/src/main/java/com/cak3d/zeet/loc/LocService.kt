package com.cak3d.zeet.loc

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.annotation.RequiresApi
import com.cak3d.zeet.R
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.roundToLong

/** Gang map in the background: while you share your spot, this keeps it fresh even when ZeeT is closed or the
 *  screen is locked. "Nearby" is rounded to about 1 km here on the phone, before anything is sent. Ghost mode stops it. */
@RequiresApi(Build.VERSION_CODES.Q)
class LocService : Service() {
  companion object {
    const val STOP = "com.cak3d.zeet.loc.STOP"
    @Volatile var running = false
    const val SB = "https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/"
    const val ANON = "sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU" // publishable key, same one the website uses

    fun prefs(ctx: Context) = ctx.getSharedPreferences("zeetloc", 0)

    /** call a database function as the anonymous app (the phone's own key proves who it is) */
    fun rpc(fn: String, body: JSONObject): String {
      val c = URL(SB + fn).openConnection() as HttpURLConnection
      c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 15000; c.readTimeout = 15000
      c.setRequestProperty("apikey", ANON); c.setRequestProperty("Authorization", "Bearer $ANON"); c.setRequestProperty("Content-Type", "application/json")
      c.outputStream.use { it.write(body.toString().toByteArray()) }
      if (c.responseCode !in 200..299) throw Exception((c.errorStream?.bufferedReader()?.readText() ?: "").let { Regex("\"message\":\"([^\"]+)").find(it)?.groupValues?.get(1) ?: "Couldn't reach ZeeT" })
      return c.inputStream.bufferedReader().readText()
    }
  }

  private val client by lazy { LocationServices.getFusedLocationProviderClient(this) }
  private var mode = "nearby"

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("zeetloc", "Gang map in the background", NotificationManager.IMPORTANCE_LOW))
    startForeground(2, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
    running = true
    mode = prefs(this).getString("mode", "nearby") ?: "nearby"
    listen()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP) turnOff()
    else { // turned on again (maybe relinked or switched exact/nearby): pick up the latest settings
      val m = prefs(this).getString("mode", "nearby") ?: "nearby"
      if (m != mode) { mode = m; startForeground(2, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) }
      listen()
    }
    return START_STICKY
  }

  override fun onDestroy() {
    try { client.removeLocationUpdates(cb) } catch (_: Exception) {}
    running = false
    super.onDestroy()
  }

  @SuppressLint("MissingPermission")
  private fun listen() {
    try { client.removeLocationUpdates(cb) } catch (_: Exception) {}
    // precise: GPS-level every 2 min; nearby: rough (cell/Wi-Fi) every 5 min, saves battery
    val req = if (mode == "precise") LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 120_000).setMinUpdateDistanceMeters(25f).build()
      else LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, 300_000).setMinUpdateDistanceMeters(300f).build()
    try { client.requestLocationUpdates(req, cb, Looper.getMainLooper()) } catch (_: SecurityException) { turnOff() }
    // send a spot right away instead of waiting for the first scheduled one
    try {
      client.getCurrentLocation(if (mode == "precise") Priority.PRIORITY_HIGH_ACCURACY else Priority.PRIORITY_BALANCED_POWER_ACCURACY, null)
        .addOnSuccessListener { l -> if (l != null) send(l) else client.lastLocation.addOnSuccessListener { it?.let { send(it) } } }
    } catch (_: SecurityException) {}
  }

  private val cb = object : LocationCallback() {
    override fun onLocationResult(r: LocationResult) { r.lastLocation?.let { send(it) } }
  }

  private fun round(v: Double, places: Int): Double { val f = Math.pow(10.0, places.toDouble()); return (v * f).roundToLong() / f }

  private fun send(l: Location) {
    val key = prefs(this).getString("key", null) ?: return turnOff()
    val places = if (mode == "precise") 5 else 2
    Thread {
      val next = try { rpc("zt_loc_push", JSONObject().put("p_key", key).put("p_lat", round(l.latitude, places)).put("p_lng", round(l.longitude, places))).trim('"', ' ', '\n') } catch (_: Exception) { null }
      if (next == null) return@Thread // offline: try again on the next fix
      prefs(this).edit().putLong("last", System.currentTimeMillis()).apply()
      if (next == "off") { prefs(this).edit().remove("key").apply(); turnOff() }
      else if (next != mode) { mode = next; prefs(this).edit().putString("mode", next).apply(); android.os.Handler(Looper.getMainLooper()).post { listen() } }
    }.start()
  }

  private fun turnOff() {
    prefs(this).edit().putBoolean("on", false).apply()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun note(): Notification {
    val open = PendingIntent.getActivity(this, 0, Intent(this, LocActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    val stop = PendingIntent.getService(this, 1, Intent(this, LocService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
    return Notification.Builder(this, "zeetloc").setSmallIcon(R.drawable.ic_notify)
      .setContentTitle("Sharing your spot with your gang")
      .setContentText(if (mode == "precise") "Exact spot, kept fresh while ZeeT is closed" else "Rough area (about 1 km), kept fresh while ZeeT is closed")
      .setContentIntent(open).setOngoing(true)
      .addAction(Notification.Action.Builder(null, "Stop", stop).build()).build()
  }
}

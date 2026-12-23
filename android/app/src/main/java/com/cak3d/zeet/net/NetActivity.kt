package com.cak3d.zeet.net

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

/** The ZeeT Net screen: turn it on, see which of your gang is nearby, and message them over Bluetooth. */
class NetActivity : Activity() {
  private val BG = Color.parseColor("#0d0716"); private val CARD = Color.parseColor("#1b1030"); private val LINE = Color.parseColor("#2e1d4a")
  private val TEXT = Color.WHITE; private val SUB = Color.parseColor("#b8a6d9"); private val ACCENT = Color.parseColor("#c026d3"); private val GOOD = Color.parseColor("#34d399")
  private lateinit var root: LinearLayout
  private var chatWith: String? = null
  private var draft = ""
  private var setupMsg: String? = null

  override fun onCreate(s: Bundle?) {
    super.onCreate(s)
    window.statusBarColor = BG; window.navigationBarColor = BG
    root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(BG) }
    root.setOnApplyWindowInsetsListener { v, ins ->
      val b = if (Build.VERSION.SDK_INT >= 30) ins.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime()).let { intArrayOf(it.left, it.top, it.right, it.bottom) } else intArrayOf(0, 0, 0, 0)
      v.setPadding(b[0] + dp(16), b[1] + dp(12), b[2] + dp(16), b[3] + dp(12)); ins
    }
    setContentView(root)
    handle(intent)
  }

  override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); handle(i) }

  override fun onResume() {
    super.onResume()
    if (Build.VERSION.SDK_INT >= 33) NetService.onChange = { if (draftField?.hasFocus() != true && state() != shown) render() }
    render()
  }

  override fun onPause() { if (Build.VERSION.SDK_INT >= 33) NetService.onChange = null; super.onPause() }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() { if (chatWith != null) { chatWith = null; render() } else backToZeet() }

  private fun handle(i: Intent?) {
    i?.getStringExtra("friend")?.let { chatWith = it }
    val code = i?.data?.getQueryParameter("c")
    if (code != null && Build.VERSION.SDK_INT >= 33) {
      setupMsg = "Setting up ZeeT Net…"
      Thread { redeem(code) }.start()
    }
    render()
  }

  /** trade the one-time code from the ZeeT app for your gang's public keys */
  private fun redeem(code: String) {
    if (Build.VERSION.SDK_INT < 33) return
    val msg = try {
      val me = NetCrypto.identity(this)
      NetStore.saveSetup(this, JSONObject(com.cak3d.zeet.Api.rpc("zt_net_redeem", JSONObject().put("p_code", code).put("p_pub", me.pub))))
      if (NetService.running) startService(Intent(this, NetService::class.java).setAction(NetService.RELOAD))
      null
    } catch (e: Exception) { e.message ?: "No internet. Try again when you're online." }
    runOnUiThread { setupMsg = msg; render() }
  }

  private val perms get() = arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.NEARBY_WIFI_DEVICES, Manifest.permission.POST_NOTIFICATIONS)

  private fun turnOn() {
    val missing = perms.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
    if (missing.isNotEmpty()) { requestPermissions(missing.toTypedArray(), 7); return }
    NetStore.setOn(this, true)
    startForegroundService(Intent(this, NetService::class.java))
    render()
  }

  override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) {
    val bt = listOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT)
    if (bt.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) turnOn()
    else { setupMsg = "ZeeT Net needs the Nearby devices permission to find your gang. You can turn it on in your phone's settings for ZeeT."; render() }
  }

  // ---------- drawing ----------
  private var draftField: EditText? = null
  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
  private fun round(c: Int, r: Int = 18, stroke: Int? = null) = GradientDrawable().apply { setColor(c); cornerRadius = dp(r).toFloat(); stroke?.let { setStroke(dp(1), it) } }
  private fun text(s: String, size: Float = 15f, color: Int = TEXT, bold: Boolean = false) = TextView(this).apply {
    text = s; textSize = size; setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD; setLineSpacing(0f, 1.15f)
  }
  private fun card(vararg kids: View) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL; background = round(CARD, 18, LINE); setPadding(dp(14), dp(12), dp(14), dp(12))
    kids.forEach { addView(it) }
    layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) }
  }
  private fun button(s: String, primary: Boolean = true, onClick: () -> Unit) = Button(this).apply {
    text = s; isAllCaps = false; textSize = 15f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD
    background = round(if (primary) ACCENT else LINE, 999); stateListAnimator = null
    setPadding(dp(18), dp(10), dp(18), dp(10)); setOnClickListener { onClick() }
  }

  /** what the screen shows right now: redraw only when this changes, so a tap never lands on a view that just got replaced */
  private var shown = ""
  private fun state(): String {
    if (Build.VERSION.SDK_INT < 33) return "old"
    val gang = NetStore.gang(this)
    return listOf(chatWith, setupMsg, NetStore.meId(this), NetService.running, NetService.links.size, NetStore.bridge(this), NetService.lastBridge > 0 && System.currentTimeMillis() - NetService.lastBridge < 180_000,
      gang.joinToString { "${it.id}:${NetService.isNear(it.id)}:${NetService.near[it.id]?.second}:${NetStore.unread(this, it.id)}" },
      chatWith?.let { NetStore.chat(this, it).size }).joinToString("|")
  }


  /** back to the ZeeT app itself (opens it if ZeeT Net was started on its own, e.g. from the icon shortcut) */
  private fun backToZeet() {
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
    finish()
  }

  private fun render() {
    shown = state()
    root.removeAllViews()
    if (Build.VERSION.SDK_INT < 33) {
      root.addView(text("ZeeT Net", 28f, bold = true))
      root.addView(card(text("ZeeT Net needs Android 13 or newer. This phone is on an older version, so it can't use it.", color = SUB)))
      return
    }
    val friend = chatWith?.let { id -> NetStore.gang(this).firstOrNull { it.id == id } }
    if (friend != null) return renderChat(friend)
    chatWith = null

    val head = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    head.addView(button("‹  Back to ZeeT", false) { backToZeet() }.apply { textSize = 13f; setPadding(dp(14), dp(6), dp(14), dp(6)); layoutParams = LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = dp(8) } })
    head.addView(text("ZeeT Net", 28f, bold = true))
    head.addView(text("Android only · Bluetooth · works with no internet", 13f, SUB))
    root.addView(head)
    val scroll = ScrollView(this).apply { layoutParams = LinearLayout.LayoutParams(-1, 0, 1f) }
    val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    scroll.addView(col)
    root.addView(scroll)

    setupMsg?.let { col.addView(card(text(it, 14f, SUB))) }
    if (NetStore.meId(this) == null) {
      col.addView(card(text("Set it up from ZeeT", 17f, bold = true), text("Open ZeeT, go to Gang, and tap Open ZeeT Net. That links this phone to your account and your gang.", 14f, SUB)))
      return
    }
    val on = NetService.running
    val n = NetService.links.size
    val status = card(
      text(if (on) "ZeeT Net is on" else "ZeeT Net is off", 18f, if (on) GOOD else TEXT, true),
      text(if (!on) "Turn it on to find your gang nearby and message them over Bluetooth, even with no signal."
        else if (n == 0) "Looking for ZeeT phones nearby…" else "Linked to $n ZeeT ${if (n == 1) "phone" else "phones"} nearby", 14f, SUB)
    )
    status.addView(button(if (on) "Turn off" else "Turn on", !on) {
      if (on) startService(Intent(this, NetService::class.java).setAction(NetService.STOP)) else turnOn()
    }.apply { layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(10) } })
    col.addView(status)

    val br = NetStore.bridge(this)
    val bridgeOk = NetService.lastBridge > 0 && System.currentTimeMillis() - NetService.lastBridge < 180_000
    val bridgeCard = card(
      text("Reach further over the internet", 16f, bold = true),
      text(if (!br) "Off. Messages only travel phone to phone over Bluetooth."
        else if (on && bridgeOk) "On, and this phone is online: your locked messages can also reach your gang far away, and it helps carry other people's."
        else "On. Whenever this phone has internet (cell data, home or public Wi-Fi), locked messages also travel through ZeeT so they reach your gang far away. Nobody, not even ZeeT, can read them.", 13f, if (br && on && bridgeOk) GOOD else SUB)
    )
    bridgeCard.addView(button(if (br) "Turn off" else "Turn on", !br) { NetStore.setBridge(this, !br); render() }.apply { textSize = 13f; layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(8) } })
    col.addView(bridgeCard)

    val gang = NetStore.gang(this)
    col.addView(text("Your gang", 13f, SUB, true).apply { setPadding(dp(4), dp(18), 0, 0) })
    if (gang.isEmpty()) col.addView(card(text("Nobody in your gang has set up ZeeT Net yet. When they do, open ZeeT Net from the Gang tab again to add them.", 14f, SUB)))
    gang.sortedByDescending { NetService.isNear(it.id) }.forEach { f ->
      val near = NetService.isNear(f.id)
      val hops = NetService.near[f.id]?.second ?: 1
      val unread = NetStore.unread(this, f.id)
      val row = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
        background = round(CARD, 18, if (near) GOOD else LINE); setPadding(dp(14), dp(12), dp(14), dp(12))
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) }
        setOnClickListener { chatWith = f.id; NetStore.clearUnread(this@NetActivity, f.id); render() }
      }
      row.addView(text(f.avatar.ifBlank { "🙂" }, 26f).apply { setPadding(0, 0, dp(12), 0) })
      val mid = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; layoutParams = LinearLayout.LayoutParams(0, -2, 1f) }
      mid.addView(text(f.name, 16f, bold = true))
      mid.addView(text(if (!on) "Turn ZeeT Net on to look" else if (near) (if (hops <= 1) "Nearby" else "Nearby · through $hops phones") else "Not nearby right now", 13f, if (near && on) GOOD else SUB))
      row.addView(mid)
      if (unread > 0) row.addView(text(" $unread ", 13f, Color.WHITE, true).apply { background = round(ACCENT, 999); setPadding(dp(8), dp(2), dp(8), dp(2)) })
      col.addView(row)
    }
    col.addView(text("Only your gang can see you're here or read your messages. Other ZeeT phones in between only pass messages along, locked, so they can reach people further away. Your chats are saved only on your phone. If Reach further is on, locked copies can pass through ZeeT for up to a day, and ZeeT can't read them.", 12f, SUB).apply { setPadding(dp(4), dp(18), dp(4), dp(8)) })
  }

  private fun renderChat(f: Friend) {
    NetStore.clearUnread(this, f.id)
    val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    bar.addView(button("‹", false) { chatWith = null; render() }.apply { layoutParams = LinearLayout.LayoutParams(dp(48), dp(48)); setPadding(0, 0, 0, 0); textSize = 22f })
    val t = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
    t.addView(text(f.name, 20f, bold = true))
    val near = NetService.running && NetService.isNear(f.id)
    t.addView(text(if (!NetService.running) "ZeeT Net is off" else if (near) "Nearby on ZeeT Net" else "Not nearby. Messages wait and hop over when a path shows up", 12f, if (near) GOOD else SUB))
    bar.addView(t)
    root.addView(bar)

    val scroll = ScrollView(this).apply { layoutParams = LinearLayout.LayoutParams(-1, 0, 1f) }
    val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, dp(8), 0, dp(8)) }
    scroll.addView(col)
    val msgs = NetStore.chat(this, f.id)
    if (msgs.isEmpty()) col.addView(text("No messages yet. Say something, it goes over Bluetooth.", 14f, SUB).apply { gravity = Gravity.CENTER; setPadding(0, dp(40), 0, 0) })
    val fmt = DateFormat.getTimeInstance(DateFormat.SHORT)
    msgs.forEach { m ->
      val bubble = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; background = round(if (m.mine) ACCENT else CARD, 16, if (m.mine) null else LINE)
        setPadding(dp(12), dp(8), dp(12), dp(8))
        layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(6); gravity = if (m.mine) Gravity.END else Gravity.START; if (m.mine) leftMargin = dp(48) else rightMargin = dp(48) }
      }
      bubble.addView(text(m.text, 15f))
      bubble.addView(text(fmt.format(Date(m.at)), 11f, if (m.mine) Color.parseColor("#f5d0fe") else SUB))
      col.addView(bubble)
    }
    root.addView(scroll)
    scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }

    val inputRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    val input = EditText(this).apply {
      hint = "Message ${f.name}"; setText(draft); setTextColor(TEXT); setHintTextColor(SUB); textSize = 15f
      background = round(CARD, 999, LINE); setPadding(dp(16), dp(10), dp(16), dp(10))
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
      layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
      addTextChangedListener(object : android.text.TextWatcher {
        override fun afterTextChanged(e: android.text.Editable?) { draft = e?.toString() ?: "" }
        override fun beforeTextChanged(a: CharSequence?, b: Int, c: Int, d: Int) {}
        override fun onTextChanged(a: CharSequence?, b: Int, c: Int, d: Int) {}
      })
    }
    draftField = input
    inputRow.addView(input)
    inputRow.addView(button("Send") {
      val msg = draft.trim()
      if (msg.isEmpty()) return@button
      if (!NetService.running) { turnOn(); return@button }
      if (NetService.instance?.sendTo(f.id, msg.take(2000)) == true) { draft = ""; input.setText(""); render() }
    }.apply { layoutParams = LinearLayout.LayoutParams(-2, -2).apply { leftMargin = dp(8) } })
    root.addView(inputRow)
  }
}

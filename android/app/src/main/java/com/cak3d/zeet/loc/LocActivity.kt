package com.cak3d.zeet.loc

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/** Opened from the Gang map (zeetlocation://open?c=one-time-code): links this phone, asks for location, starts sharing in the background. */
class LocActivity : Activity() {
  private val BG = Color.parseColor("#0d0716"); private val CARD = Color.parseColor("#1b1030"); private val SUB = Color.parseColor("#b8a6d9"); private val ACCENT = Color.parseColor("#c026d3"); private val GOOD = Color.parseColor("#34d399")
  private lateinit var root: LinearLayout
  private var msg: String? = null

  override fun onCreate(s: Bundle?) {
    super.onCreate(s)
    window.statusBarColor = BG; window.navigationBarColor = BG
    root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(BG); setPadding(dp(20), dp(56), dp(20), dp(20)) }
    setContentView(root)
    handle(intent)
  }

  override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); handle(i) }

  private fun handle(i: Intent?) {
    val code = i?.data?.getQueryParameter("c")
    if (code != null) {
      msg = "Linking this phone…"
      Thread {
        val err = try {
          val r = JSONObject(LocService.rpc("zt_loc_redeem", JSONObject().put("p_code", code)))
          LocService.prefs(this).edit().putString("key", r.getString("key")).putString("mode", r.getString("mode")).apply()
          if (r.getString("mode") == "off") "Share your spot on the Gang map first, then turn this on." else null
        } catch (e: Exception) { e.message ?: "No internet. Try again when you're online." }
        runOnUiThread { msg = err; render(); if (err == null) start() }
      }.start()
    }
    render()
  }

  private fun start() {
    if (Build.VERSION.SDK_INT < 29) { msg = "This needs Android 10 or newer."; return render() }
    val precise = LocService.prefs(this).getString("mode", "nearby") == "precise"
    val need = mutableListOf(Manifest.permission.ACCESS_COARSE_LOCATION)
    if (precise) need += Manifest.permission.ACCESS_FINE_LOCATION
    if (Build.VERSION.SDK_INT >= 33) need += Manifest.permission.POST_NOTIFICATIONS
    val missing = need.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
    if (missing.isNotEmpty()) return requestPermissions(missing.toTypedArray(), 8)
    LocService.prefs(this).edit().putBoolean("on", true).apply()
    startForegroundService(Intent(this, LocService::class.java))
    msg = null
    render()
  }

  override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) {
    if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) start()
    else { msg = "ZeeT needs location to keep your spot fresh. You can allow it in your phone's settings for ZeeT."; render() }
  }

  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
  private fun t(s: String, size: Float, c: Int = Color.WHITE, bold: Boolean = false) = TextView(this).apply { text = s; textSize = size; setTextColor(c); if (bold) typeface = Typeface.DEFAULT_BOLD; setLineSpacing(0f, 1.15f); setPadding(0, dp(6), 0, dp(6)) }
  private fun btn(s: String, primary: Boolean, go: () -> Unit) = Button(this).apply {
    text = s; isAllCaps = false; textSize = 15f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; stateListAnimator = null
    background = GradientDrawable().apply { setColor(if (primary) ACCENT else CARD); cornerRadius = dp(999).toFloat() }
    setPadding(dp(18), dp(10), dp(18), dp(10)); setOnClickListener { go() }
    layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(14) }
  }


  /** back to the ZeeT app itself (opens it if ZeeT Net was started on its own, e.g. from the icon shortcut) */
  private fun backToZeet() {
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
    finish()
  }

  private fun render() {
    root.removeAllViews()
    val on = LocService.running || LocService.prefs(this).getBoolean("on", false)
    root.addView(t("Gang map", 28f, bold = true))
    root.addView(t(if (on) "Your spot stays fresh even when ZeeT is closed or your screen is locked." else "Background sharing is off.", 16f, if (on) GOOD else SUB))
    msg?.let { root.addView(t(it, 14f, SUB)) }
    root.addView(t("Only your gang sees it. Go ghost on the Gang map, or tap Stop in the notification, and it stops right away.", 13f, SUB))
    if (on) root.addView(btn("Stop sharing in the background", false) { startService(Intent(this, LocService::class.java).setAction(LocService.STOP)); LocService.prefs(this).edit().putBoolean("on", false).apply(); render() })
    else if (LocService.prefs(this).getString("key", null) != null) root.addView(btn("Turn it back on", true) { start() })
    root.addView(btn("Back to ZeeT", false) { backToZeet() })
  }
}

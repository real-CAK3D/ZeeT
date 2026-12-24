package com.cak3d.zeet.drop

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.text.format.DateFormat
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import com.cak3d.zeet.Api
import com.cak3d.zeet.R
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale

/** Drops: the newest drawing / note / photo from your gang, shown on the home screen widget.
 *  The phone keeps its own key (from linking in ZeeT) and asks ZeeT's server for the newest drop;
 *  a Firebase push says "there's a new one" so it shows up right away. */
object Drops {
  private const val FN = "https://rmshsswlodfvdffnlqdy.supabase.co/functions/v1/zt-drop"
  fun prefs(c: Context) = c.getSharedPreferences("drop", Context.MODE_PRIVATE)
  private fun pic(c: Context) = File(c.filesDir, "drop.img")

  /** ask for the newest drop, download its picture if it's new, then redraw every widget. Runs off the main thread. */
  fun refresh(c: Context) {
    val key = prefs(c).getString("key", null) ?: return Widgets.renderAll(c)
    try {
      val con = URL(FN).openConnection() as HttpURLConnection
      con.requestMethod = "POST"; con.doOutput = true; con.connectTimeout = 15000; con.readTimeout = 20000
      con.setRequestProperty("Content-Type", "application/json")
      val body = JSONObject().put("key", key).put("w", org.json.JSONArray(Widgets.placed(c)))
        .put("today", SimpleDateFormat("yyyy-MM-dd", Locale.US).format(java.util.Date()))
      con.outputStream.use { it.write(body.toString().toByteArray()) }
      if (con.responseCode == 401) { prefs(c).edit().clear().apply(); pic(c).delete(); return Widgets.renderAll(c) }
      if (con.responseCode !in 200..299) return Widgets.renderAll(c)
      val j = JSONObject(con.inputStream.bufferedReader().readText())
      // Chats / My stats / Who's on: kept as JSON for their widgets
      val e = prefs(c).edit()
      for (k in listOf("chat", "stats", "gang")) if (j.has(k)) e.putString("w_$k", j.get(k).toString())
      e.apply()
      val d = j.optJSONObject("drop")
      if (d == null) { prefs(c).edit().remove("id").apply(); pic(c).delete(); return Widgets.renderAll(c) }
      val id = d.getString("id")
      if (id != prefs(c).getString("id", null) || !pic(c).exists()) {
        val img = URL(d.getString("img")).openConnection() as HttpURLConnection
        img.connectTimeout = 15000; img.readTimeout = 20000
        val tmp = File(c.filesDir, "drop.tmp")
        img.inputStream.use { i -> tmp.outputStream().use { i.copyTo(it) } }
        tmp.renameTo(pic(c))
      }
      prefs(c).edit().putString("id", id).putString("from", d.optString("from", "Someone")).putString("at", d.optString("at")).apply()
    } catch (_: Exception) { /* offline: keep showing the last one */ }
    Widgets.renderAll(c)
  }

  private fun bitmap(c: Context): Bitmap? {
    val f = pic(c)
    if (!f.exists()) return null
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(f.path, o)
    var s = 1
    while (o.outWidth / (s * 2) >= 600) s *= 2 // widgets get a small memory budget
    return BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = s })
  }

  private fun label(c: Context): String {
    val from = prefs(c).getString("from", "Someone")
    val at = prefs(c).getString("at", null) ?: return from ?: ""
    return try {
      val t = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.parse(at.take(19))!!.time
      val time = DateFormat.getTimeFormat(c).format(t)
      "$from · " + if (DateUtils.isToday(t)) time else SimpleDateFormat("EEE", Locale.getDefault()).format(t) + " " + time
    } catch (_: Exception) { from ?: "" }
  }

  fun render(c: Context) {
    val m = AppWidgetManager.getInstance(c)
    val ids = m.getAppWidgetIds(ComponentName(c, DropWidget::class.java))
    if (ids.isEmpty()) return
    val linked = prefs(c).getString("key", null) != null
    val bmp = if (linked) bitmap(c) else null
    val open = PendingIntent.getActivity(c, 7,
      Intent(Intent.ACTION_VIEW, Uri.parse("https://zeetchat.vercel.app/?drops=1")).setPackage(c.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val v = RemoteViews(c.packageName, R.layout.drop_widget)
    if (bmp != null) {
      v.setImageViewBitmap(R.id.drop_img, bmp)
      v.setViewVisibility(R.id.drop_img, View.VISIBLE); v.setViewVisibility(R.id.drop_by, View.VISIBLE); v.setViewVisibility(R.id.drop_empty, View.GONE)
      v.setTextViewText(R.id.drop_by, label(c))
    } else {
      v.setViewVisibility(R.id.drop_img, View.GONE); v.setViewVisibility(R.id.drop_by, View.GONE); v.setViewVisibility(R.id.drop_empty, View.VISIBLE)
      v.setTextViewText(R.id.drop_empty, if (linked) "No drops yet.\nWhen your gang draws you something, it lands here." else "Tap to link this widget in ZeeT\n(Gang → Drops → Set up my widget)")
    }
    v.setOnClickPendingIntent(R.id.drop_root, open)
    m.updateAppWidget(ids, v)
  }
}

class DropWidget : AppWidgetProvider() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    Drops.render(c)
    Widgets.refreshAsync(c, goAsync())
  }
}

/** Firebase: "someone dropped on you" -> fetch it now; a new push token -> tell ZeeT */
class DropPush : FirebaseMessagingService() {
  override fun onMessageReceived(m: RemoteMessage) { Drops.refresh(applicationContext) }
  override fun onNewToken(t: String) {
    val key = Drops.prefs(this).getString("key", null) ?: return
    try { Api.rpc("zt_drop_token", JSONObject().put("p_key", key).put("p_fcm", t)) } catch (_: Exception) {}
  }
}

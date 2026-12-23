package com.cak3d.zeet.net

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** What ZeeT Net keeps on the phone: who you are, your gang (names + public keys) and your chats. Nothing here goes to a server. */
class Friend(val id: String, val name: String, val avatar: String, val pub: String) {
  var tagKey = ByteArray(0)
  var encKey = ByteArray(0)
}

class Msg(val id: String, val mine: Boolean, val text: String, val at: Long)

object NetStore {
  private fun p(ctx: Context) = ctx.getSharedPreferences("zeetnet", 0)
  fun meId(ctx: Context): String? = p(ctx).getString("me_id", null)
  fun meName(ctx: Context): String = p(ctx).getString("me_name", "") ?: ""
  fun isOn(ctx: Context) = p(ctx).getBoolean("on", false)
  fun setOn(ctx: Context, on: Boolean) = p(ctx).edit().putBoolean("on", on).apply()
  fun relayKey(ctx: Context): String? = p(ctx).getString("relay", null)
  /** pass locked messages through ZeeT's server when this phone has internet (on unless turned off) */
  fun bridge(ctx: Context) = p(ctx).getBoolean("bridge", true)
  fun setBridge(ctx: Context, on: Boolean) = p(ctx).edit().putBoolean("bridge", on).apply()
  fun lastDown(ctx: Context): String? = p(ctx).getString("down_at", null)
  fun setLastDown(ctx: Context, at: String) = p(ctx).edit().putString("down_at", at).apply()

  fun saveSetup(ctx: Context, res: JSONObject) {
    val me = res.getJSONObject("me")
    p(ctx).edit().putString("relay", res.optString("relay").ifBlank { null }).putString("me_id", me.getString("id")).putString("me_name", me.optString("name"))
      .putString("gang", res.optJSONArray("gang")?.toString() ?: "[]").putLong("synced", System.currentTimeMillis()).apply()
  }

  fun gang(ctx: Context): List<Friend> {
    val a = JSONArray(p(ctx).getString("gang", "[]"))
    return (0 until a.length()).map { a.getJSONObject(it) }.map { Friend(it.getString("id"), it.optString("name", "?"), it.optString("avatar", ""), it.getString("pub")) }
  }

  private fun file(ctx: Context, friend: String) = File(ctx.filesDir, "zeetnet-chat-$friend.json")

  fun chat(ctx: Context, friend: String): List<Msg> = synchronized(this) {
    val f = file(ctx, friend)
    if (!f.exists()) return emptyList()
    val a = try { JSONArray(f.readText()) } catch (_: Exception) { JSONArray() }
    (0 until a.length()).map { a.getJSONObject(it) }.map { Msg(it.getString("id"), it.getBoolean("mine"), it.getString("text"), it.getLong("at")) }
  }

  fun add(ctx: Context, friend: String, m: Msg) = synchronized(this) {
    val list = chat(ctx, friend).filter { it.id != m.id } + m
    val a = JSONArray()
    list.takeLast(500).forEach { a.put(JSONObject().put("id", it.id).put("mine", it.mine).put("text", it.text).put("at", it.at)) }
    file(ctx, friend).writeText(a.toString())
    if (!m.mine) p(ctx).edit().putInt("unread_$friend", unread(ctx, friend) + 1).apply()
  }

  fun unread(ctx: Context, friend: String) = p(ctx).getInt("unread_$friend", 0)
  fun clearUnread(ctx: Context, friend: String) = p(ctx).edit().remove("unread_$friend").apply()
}

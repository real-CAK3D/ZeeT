package com.cak3d.zeet.net

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.annotation.RequiresApi
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** ZeeT Net keys. Each phone has its own X25519 key pair; the private half never leaves the phone
 *  (it is stored locked with a key from the Android Keystore). Two gang members derive the same pair key,
 *  and from it a tag key (to recognise each other) and a message key (AES-256-GCM). */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
object NetCrypto {
  private const val WRAP = "zeetnet-wrap"
  private val X509 = byteArrayOf(0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x03, 0x21, 0x00)
  val rnd = SecureRandom()

  fun b64(b: ByteArray): String = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
  fun unb64(s: String): ByteArray = Base64.decode(s, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
  fun random(n: Int) = ByteArray(n).also { rnd.nextBytes(it) }

  fun hmac(key: ByteArray, vararg parts: ByteArray): ByteArray {
    val m = Mac.getInstance("HmacSHA256")
    m.init(SecretKeySpec(key, "HmacSHA256"))
    parts.forEach { m.update(it) }
    return m.doFinal()
  }

  private fun wrapKey(): SecretKey {
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (ks.getKey(WRAP, null) as? SecretKey)?.let { return it }
    val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    g.init(KeyGenParameterSpec.Builder(WRAP, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
    return g.generateKey()
  }

  class Identity(val priv: PrivateKey, val pub: String)

  /** this phone's key pair, made the first time */
  fun identity(ctx: Context): Identity {
    val p = ctx.getSharedPreferences("zeetnet", 0)
    val stored = p.getString("priv", null)
    val pub = p.getString("pub", null)
    if (stored != null && pub != null) {
      try {
        val all = unb64(stored)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, wrapKey(), GCMParameterSpec(128, all.copyOfRange(0, 12)))
        val pk = KeyFactory.getInstance("XDH").generatePrivate(PKCS8EncodedKeySpec(c.doFinal(all, 12, all.size - 12)))
        return Identity(pk, pub)
      } catch (_: Exception) { /* keystore was reset: make a new pair below */ }
    }
    val kp = KeyPairGenerator.getInstance("XDH").generateKeyPair()
    val raw = kp.public.encoded.let { it.copyOfRange(it.size - 32, it.size) }
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.ENCRYPT_MODE, wrapKey())
    val sealed = c.iv + c.doFinal(kp.private.encoded)
    val pubS = b64(raw)
    p.edit().putString("priv", b64(sealed)).putString("pub", pubS).apply()
    return Identity(kp.private, pubS)
  }

  private fun pubKey(raw: String): PublicKey = KeyFactory.getInstance("XDH").generatePublic(X509EncodedKeySpec(X509 + unb64(raw)))

  /** the key two gang members share: X25519, then HKDF-SHA256 bound to both user ids */
  fun pairKey(me: Identity, myId: String, theirPub: String, theirId: String): ByteArray {
    val ka = KeyAgreement.getInstance("XDH")
    ka.init(me.priv)
    ka.doPhase(pubKey(theirPub), true)
    val prk = hmac("zeetnet-v1".toByteArray(), ka.generateSecret())
    return hmac(prk, listOf(myId, theirId).sorted().joinToString("|").toByteArray(), byteArrayOf(1))
  }

  fun tag(tagKey: ByteArray, type: Byte, id: ByteArray): ByteArray = hmac(tagKey, byteArrayOf(type), id).copyOf(4)

  fun seal(key: ByteArray, id: ByteArray, plain: ByteArray): ByteArray {
    val iv = random(12)
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
    c.updateAAD(id)
    return iv + c.doFinal(plain)
  }

  fun open(key: ByteArray, id: ByteArray, data: ByteArray): ByteArray? = try {
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, data, 0, 12))
    c.updateAAD(id)
    c.doFinal(data, 12, data.size - 12)
  } catch (_: Exception) { null }
}

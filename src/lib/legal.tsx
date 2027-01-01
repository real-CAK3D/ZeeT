import type { ReactNode } from 'react'
import { OWNER } from './brand'
import { Ico } from '../ui/icons'

// Bump this whenever any of the three documents change in a way people should re-read.
// Everyone whose accepted version is older sees the accept screen again.
export const LEGAL_VERSION = '2027-01-01.26'
export const LEGAL_UPDATED = 'January 1, 2027'
/** what changed in this version, shown on the "please re-read" screen */
export const LEGAL_CHANGES = [
  "Chat backup (optional, off unless you turn it on): your direct messages, photos and voice notes are locked on your phone with a backup password only you know, then stored on our server so a new phone can get them back. We can't read the backup or reset its password. Disappearing messages are never in it. You can delete it any time in Settings > Data.",
  "Home screen widgets (Android app): besides Drops, you can add Chats, My stats, Who's on and Shortcuts widgets. Once you link them, the phone uses its widget key to fetch the newest messages from your rooms, your own stats, and which of your gang are online, and shows them on your home screen, where anyone holding your unlocked phone can see them. When someone writes in one of your rooms, Firebase Cloud Messaging sends the phone a signal (no text) so the Chats widget updates. Remove the widgets or unlink them any time.",
  "Drops: pictures, notes and drawings you send to your gang with Drops are stored on our server (Supabase) so the people you picked can see them, in ZeeT and on their home screen widget, and are deleted after 7 days. Only you and the people you sent one to can see it. If you link the ZeeT Android app's Drops widget, we store a key for that phone and the push token Google's Firebase Cloud Messaging gives it, so the widget updates the moment someone drops on you. The push itself carries no picture or text, only a signal to check for new drops. You can turn drops off, delete drops you got, or unlink the widget any time.",
  "ZeeT Net now reaches further: when a ZeeT Net phone has internet, the locked messages it carries also pass through our server for up to 24 hours so they can reach your gang far away. We can't read them. Turn off \"Reach further over the internet\" in ZeeT Net to keep messages Bluetooth-only.",
  'Form coach (workout rooms): it tracks your body with dots on your joints using your camera or a video you pick. It all runs on your phone; the video and your body points are never sent to us. A clip you record stays on your phone unless you share it.',
  "Gang map in the background (Android app only): if you share your spot on the Gang map and turn on \"Keep it fresh when closed\", the ZeeT Android app keeps updating your spot while ZeeT is closed or your screen is locked, about every 2 minutes for an exact spot or 5 minutes for nearby. A notification shows the whole time it runs. Nearby stays rounded to about 1 km on your phone before it is sent. Only your gang sees it. Ghost mode or Stop in the notification ends it right away.",
  "ZeeT Net (Android app only): if you turn it on, your phone links up over Bluetooth and Wi-Fi Direct with ZeeT phones nearby. Only your gang can tell it's you or read your messages; to everyone else it's locked, random-looking data, and their phones may pass it along. Your chats are saved only on the phones. If \"Reach further over the internet\" is on (it is unless you turn it off), a phone with internet also passes the locked messages it carries through our server for up to 24 hours, so they can reach gang members far away; we can't read them or tell who they are for, and we delete them after a day. We store one public key per phone so your gang's phones can lock messages for you. It never uses your location.",
  "Discord status: ZeeT Bot in our ZeeT Chat server is now the main way ZeeT sees what you are playing. Lanyard, an outside service, is only asked when you connected Discord and ZeeT Bot can't see you.",
  'Verified accounts: you can prove a social or gamer tag is yours. With Discord, we ask Discord for the accounts linked there and save only the ones you tick (name and account ID), never your sign-in. Other ways: a code you put on your profile, a Minecraft skin, a Battle.net sign-in, or 2 people in your gang confirming you. Staff open your public profile to look for the code. If someone proves a name is theirs, it comes off other profiles.',
  'Link previews: links in chats, rooms, the Feed and profiles can play inside ZeeT. Nothing loads until you tap Show. When you do, that site (like YouTube, TikTok, Instagram, Facebook or Spotify) sees your IP address and can use its own cookies, under its own privacy policy. You can pin up to 4 links to your profile.',
  'Live now: if you verified your YouTube, Twitch or TikTok and "show when I\'m streaming" is on, ZeeT Bot checks every few minutes whether you are live and shows it on your card. Turn that switch off, or use ghost mode, to stop it.',
  'Age check: we ask your birthday once. The date is used to work out your age and then thrown away; we keep only an age group (13-17 or 18+) that only you can see. Birthdays on profiles are now month and day only.',
  'Crash reports: when ZeeT breaks, it sends us the error text, where in the code it happened, the screen you were on, the app version and your phone and browser type. Emails, link details and codes are removed first. Staff see the error without your name. Kept 60 days after it last happened.',
  'Connect Discord now also sends Discord your ZeeT username, level, join date and whether you have the Day One badge, so servers can give you roles for them. You can remove it in Discord under Settings > Connections or Authorized Apps. /card posts your gamer card where you run it.',
  'Live rooms: if a room owner or admin turns on "Show in ZeeT Chat when live", our Discord shows the room name, icon, mode and how many people are in the call, with a join button. No names. It is off by default.',
  'Invites: if you use /invite on the ZeeT Chat Discord, we save which invite link is yours and the Discord IDs of people who join with it, so invites can count toward promotion rewards when those are on. Rewards are in-app Aura and badges only, never money. Fake or duplicate accounts do not count and rewards from them can be removed.',
  'ZeeT Chat sync: ideas and bug reports you send in the app also appear on the ZeeT Chat Discord with your display name (for bugs: only the subject and what you typed, never your device info, errors or screenshots), and posts made there come into the app. ZeeT events scheduled on Discord show in the app. Joining the Android beta on Discord asks for the Google account email and phone model needed for Google Play testing; only ZeeT admins see them, and they are deleted after testing.',
  'Gang plans: plans you make on the Gang map are seen only by your gang (accepted friends). If you add a spot, it is saved with the plan, so do not use your home address. When you tap "I\'m here", your location is checked once to see if you are within about 300 m of the spot and is not saved; only "here" is saved. Delete your plans any time.',
  'ZeeT Chat on Discord: if your Discord is linked, ZeeT Bot can add a little Aura to your ZeeT account for games, daily claims and events in the ZeeT Chat server (at most 300 a day, never XP or levels). It keeps a Discord-only scoreboard of your Discord ID, Discord name and wins. Boosting the server adds a Server Booster badge to your ZeeT profile.',
  'Connect Discord: linking Discord now uses a real Discord sign-in instead of typing your ID, so nobody can link your Discord to their profile. Discord gives ZeeT only your Discord user ID and display name (the identify permission); we save those two things and never keep the sign-in itself. Disconnect any time in Settings, which also clears anything that came from Discord.',
  'ZeeT Bot on Discord: if you linked your Discord ID and you are in our ZeeT Chat Discord server, ZeeT Bot (run by ZeeT) reads your Discord status (the game, music or stream Discord shows, and whether you are online) and updates your ZeeT gamer card, even while ZeeT is closed. It saves only what your Show settings allow, plus the time it last saw you online (not saved in ghost mode). It also gives you ZeeT Chat roles. Discord requires you to be 13 or older. Stop it any time by clearing your Discord ID in Settings or leaving the server.',
  'Game rich presence: if you linked Discord and show what you play, we now also save what you are doing in the game as Discord reports it (like the mode or map) and when you started, and show it on your gamer card with a live dot while you are online. Turn off showing your game in Settings any time.',
  'ZeeT gamer card: your profile card can show a ZeeT gamer card made from things already on your profile (name, username, avatar, level, top badges, gaming time, best streak, what you are playing, and the icons of the platforms and socials you added, not the tags themselves). You can turn it off in Settings. Save as picture makes the image on your device; we don\'t upload it.',
  'Gamer cards: you can add up to 3 Exophase gamer cards (each with a label like PSN or Xbox) to your profile. We save only each card\'s number, label and your Exophase username. The card picture loads from Exophase (card.exophase.com) when someone opens your profile card or your settings, so Exophase sees that a device asked for it, like any website does. Remove it any time in Settings.',
  'More phone notifications: gang requests, and new messages in room chats (turn them off in Settings, or per room with Alerts from this room). Like DM alerts, they say who and what kind ("sent a message"), never the message itself.',
  'Daily relay limit: we now keep how much call data each person sent through the relay each day (just a number, never the call itself) so relayed calls can go voice-only after 2 GB in a day. These daily totals are deleted after 60 days.',
  'Stonks buyouts: if you offer to buy someone else\'s pretend company, we store the offer (company, amount, who sent it, who it went to and the answer). The coins you offer are held until the owner answers and go back to you if they say no, you cancel, or nobody answers in 3 days. Finished offers stay visible to the two of you for 3 days.',
  'Stonks safety: to stop anyone crashing or pumping the pretend market, each stock can only move so far in a day before trading on it pauses for 15 minutes, and each person can make up to 20 trades a minute and 400 a day.',
  'Stonks auto-sells: if you set a stop-loss or take-profit, we store it (company, price and number of shares) until it sells or you cancel it.',
  'Call reports: if someone in your call still has no video after 20 seconds, your app saves a short technical note about that connection (its state, what kind of route was tried, your browser version and whether you are on Wi-Fi or mobile data). It never includes IP addresses, audio or video. Only the app owner can read these, and they are deleted after 14 days.',
  'Three currencies: aura, ZeeT Points (from levelling up and badges) and ZeeTCoin (the Stonks money). We store your balance of each, and when you swap aura for ZeeTCoin. None of them are real money and none can be cashed out.',
  'Stonks is now a live pretend market: prices move on their own every 15 seconds, there are big ZSX-listed pretend companies, computer market makers that trade too, made-up headlines and small daily dividends in ZeeTCoin. The market mood uses how many people are online and the total buying and selling, never who.',
  'Streaming status: you can show that you are live (title, platform and link), set by hand or picked up from Discord if you linked it. You can attach what you are playing, listening to or streaming to a vibe, and it is saved with that vibe. Discord apps you mark as "not a game" are saved so they stay hidden.',
  'Camera rep counting in workout rooms runs only on your phone. The video is never sent or saved; only the rep count is shared with the room.',
  'The Feed: when you post a vibe you pick Everyone or My gang. Everyone means anyone with a ZeeT account can see it (text, mood, up to 4 photos, hearts and replies) until you delete it. Gang vibes stay with your gang. If a vibe gets reported 3 times it is hidden until staff check it, and staff can hide any vibe.',
  'Card colors and the crystal ball daily spin: we save the two colors you pick for your profile card, and how many times you spun the ball each day and what you won.',
  'Rule updates: you only tick the agree box once, when you join. When the rules change later, you get a note saying what changed (like this one) instead of having to accept again. Keeping on using ZeeT means you agree to the new version.',
  'Room chat: rooms now have a text chat you can use without joining a call. Text messages, GIFs and stickers sent in a room (including from a call in that room) are saved in the room for 30 days (the newest 500), so members can read them later. Only people in the room can see them. Photos sent in a call still only go to the people in the call.',
  'Call relay: if your device can’t connect straight to the others in a call or Bot Room voice (common on mobile data), the audio and video go through Cloudflare’s relay instead. It only passes the encrypted stream along, can’t see or hear it, and records nothing.',
  'Voice in Bot Rooms: if you tap Talk, your mic goes directly to the people in that room (peer-to-peer, like calls). It is never sent to or recorded by our servers, and you can mute or leave voice any time.',
  'Stonks live trades: the exchange now shows the latest trades (ticker, buy or sell, how many shares, price and when) without ever saying who traded, plus how many people hold each stock. A company owner can see the fees their company has earned them.',
  'The ZeeT Stock Exchange (Stonks): pretend companies and shares traded with aura only. Your company name, ticker and blurb, and each stock’s price and volume are visible to other users; your shares and trades are private to you. It is not real investing and nothing can be cashed out.',
  'Drip market prices now have to sit between half and double a badge’s market value (the average of its last 10 sales).',
  'Bot care side quests: we save which care jobs you did for your bot each day and which rewards you claimed, so we can give you the right aura.',
  'First person in Bot Rooms: if you turn it on, your phone’s motion sensor is read on your device to turn your bot’s head. Only where your bot stands and which way it looks is sent live to the people in that room. Nothing is saved.',
  'Your bot and its Bot Room: we save your bot (name, look, level, the commands you make and the ZeeTScript you write), what it remembers about you, your room layout, and room chat with your gang (kept 3 days in the room, plus the 90-day safety record).',
  'The command board: commands you share, and which staff member checked them.',
  'Bot Room weather is optional. If you tap "Use my location", your rough location stays on your device and goes straight to Open-Meteo for the forecast. We never see it.',
  'The Bot Room TV plays public-domain films straight from the Internet Archive, which sees your IP address like any website.',
  'New names: points are now called aura (aura points), the flair shop is the Swag shop, flair is drip, the badge market is the Drip market and the monthly pool is the pot. How they work has not changed.',
  'New aura games: scratch-off tickets, the ZeeT Lotto and the pot (a monthly pool). They use aura only, which has no money value.',
  'ZeeT is owned and run by ZayneCreations, who is named in these documents.',
  "Phone notifications: if you turn them on, we keep your device's notification address so we can tell you about messages, calls and events.",
  'Bug reports attach the app version, the screen you were on, your device type and recent errors, plus a screenshot if you add one.',
  'Staff can mute, time out or ban accounts, and you can appeal from the ban screen.',
  'Invites, the daily reward, stickers, polls, reactions and read receipts are covered, and you can download a copy of your data.'
]
export const MIN_AGE = 13

export type DocId = 'conduct' | 'terms' | 'privacy'
export const DOC_TITLES: Record<DocId, string> = {
  conduct: 'Code of Conduct',
  terms: 'Terms of Service',
  privacy: 'Privacy Policy'
}

const H = ({ children }: { children: ReactNode }) => <h3 style={{ margin: '18px 0 6px' }}>{children}</h3>

export function Conduct() {
  return (
    <>
      <p>
        ZeeT is a place to hang out with friends. To keep it fun and safe for everyone, all users agree to these rules. Breaking them can get your messages removed, your account limited, or your account banned.
      </p>
      <H>Be kind. Absolutely no:</H>
      <ul>
        <li>
          <b>Harassment or bullying</b>: picking on, threatening, stalking, or ganging up on anyone, in calls, chats, posts or anywhere else.
        </li>
        <li>
          <b>Racism, hate or slurs</b>: attacking or mocking anyone for their race, ethnicity, nationality, religion, gender, sexual orientation, disability, age or how they look. That includes "jokes", symbols and usernames.
        </li>
        <li>
          <b>Threats or violence</b>: threatening to hurt someone, encouraging self-harm, or celebrating violence.
        </li>
        <li>
          <b>Sexual content</b>: nothing sexual, ever. Never anything involving someone under 18. We report that to the authorities.
        </li>
        <li>
          <b>Sharing private info (doxxing)</b>: posting anyone's address, phone number, school, passwords, photos or private messages without their permission.
        </li>
        <li>
          <b>Scams and cheating</b>: tricking people out of accounts, items, badges or money, exploiting bugs to get aura, or using extra accounts to vote badges onto yourself or friends.
        </li>
        <li>
          <b>Selling for real money</b>: badges, aura and accounts can only be traded inside ZeeT, for aura. Never for real money or gift cards.
        </li>
        <li>
          <b>Spam</b>: flooding chats, mass friend requests, or advertising.
        </li>
        <li>
          <b>Pretending to be someone else</b>, including ZeeT staff.
        </li>
        <li>
          <b>Illegal stuff</b>: drugs, weapons sales, piracy or anything else against the law.
        </li>
        <li>
          <b>Recording people without telling them.</b> If you record a call, everyone in it must know.
        </li>
      </ul>
      <H>Staff power is a responsibility</H>
      <p>
        Creators, admins, moderators and other staff must use their powers fairly and only to keep ZeeT safe. Abusing staff powers (punishing people unfairly, reading what you shouldn't, playing favourites) gets those powers taken away.
      </p>
      <H>If something's wrong</H>
      <p>
        Use <b><Ico e="🚩" /> Report</b> on someone's profile or contact staff in <b>Settings → Support</b>. Don't send fake or spam reports. Block anyone who bothers you, and leave any room that makes you uncomfortable. If you are in danger, tell a trusted adult and contact local emergency services.
      </p>
    </>
  )
}

export function Terms() {
  return (
    <>
      <p>
        ZeeT is owned and run by <b>{OWNER}</b>. These Terms are an agreement between you and {OWNER} ("we", "us"). By making an account or using ZeeT you agree to them, to our <b>Code of Conduct</b> and to our <b>Privacy Policy</b>. If you don't agree, please don't use ZeeT.
      </p>
      <H>1. Who can use ZeeT</H>
      <p>
        You must be at least {MIN_AGE} years old. If you are under 18, you need your parent or guardian's permission, and they agree to these Terms for you. One person per account. Don't make accounts for someone else.
      </p>
      <H>2. Your account</H>
      <p>
        Keep your password secret: you're responsible for what happens on your account. If you don't set a password, your account only lives on that device and can be lost if you clear your browser. Usernames must follow the Code of Conduct.
      </p>
      <H>3. What you post</H>
      <p>
        You own what you post (messages, posts, pictures). You let us store and show it to the people you share it with so the app can work. Don't post anything you don't have the right to share. We can remove anything that breaks these Terms or the Code of Conduct.
      </p>
      <H>4. Aura, drip and badges</H>
      <p>
        Aura (our points, also called aura points), XP, levels, drip (flair from the Swag shop) and badges are just for fun inside ZeeT. They have no money value and can never be sold or traded for real money. Some badges are limited (only a set number will exist) and some can be traded with other people for aura on the Drip market (the badge market): trades are final, and the market keeps a small fee. Badges handed out automatically go to people who really use the app, decided by our rules. We may change, rebalance or reset aura and badges, and we can remove anything gained by cheating, extra accounts or bugs.
      </p>
      <H>4a. Scratch-offs, the ZeeT Lotto and the pot</H>
      <p>
        These are games played with aura only. You can't pay real money for aura, tickets or entries, and nothing you win can be cashed out. Results are random and decided by our server when you buy a ticket. There's a daily limit on tickets. The pot (our monthly pool) is drawn on the 1st of each month: one ticket wins the whole pot. We may change prices, prizes, chances and limits at any time, and we can cancel wins that came from cheating, extra accounts or bugs.
      </p>
      <H>4b. The ZeeT Stock Exchange (Stonks)</H>
      <p>
        Stonks is a pretend stock market played with ZeeTCoin, a pretend in-app currency you get from levelling up or by swapping aura (one way only). It is not real investing, the companies (including the big ZSX-listed ones) are not real businesses, the headlines are made up, and shares, dividends and ZeeTCoin can never be sold or swapped for real money. Anyone can open one company with a name and a 3 or 4 letter ticker; names, tickers and blurbs have to follow the Code of Conduct, and we can rename or remove any that don't. Prices are set by our server: they move with every trade and on their own every 15 seconds, and computer market makers also trade, so prices can go down as well as up even when you do nothing. Some companies pay small daily dividends in ZeeTCoin. Each trade has a fee, and a company's owner gets part of the fee when others trade their stock. You can lose ZeeTCoin as well as gain it. Trades are final. Each stock can only move so far in a day; when it hits that limit, trading on it pauses for 15 minutes. From level 8 you can offer ZeeTCoin to buy someone else's company, and only the owner decides whether to sell; from level 12 you can buy one of the big companies we mark For sale. You can own one company of each kind. ZeeT Corp (ZEET) is never for sale. A sold company is final, like a trade. We may change prices, fees, limits and how the market works, reset it, and undo trades that came from cheating, extra accounts or bugs.
      </p>
      <H>5. Staff, support and moderation</H>
      <p>
        ZeeT staff can warn you, remove content, take away badges or features, mute you (you can't send messages), time you out (you can't post or join calls), or ban accounts that break the rules. You'll see the reason when it happens. To check reports, staff with permission can read saved messages (see the Privacy Policy). You can contact staff or appeal a decision in Settings → Support; support and moderators can pass a ticket up to the admins and creators. We try to be fair, but we decide what's allowed.
      </p>
      <H>6. Other services</H>
      <p>
        If you connect Spotify, Steam, Discord or YouTube, their own terms and privacy policies also apply. We aren't responsible for those services.
      </p>
      <H>7. No guarantees</H>
      <p>
        ZeeT is a free hobby project provided "as is". It might have bugs, go down, lose data, or change or stop at any time. Calls connect directly between users, or through a relay when they can't, so call quality depends on your internet. As far as the law allows, we aren't liable for any loss or harm from using ZeeT.
      </p>
      <H>8. Leaving</H>
      <p>
        You can stop using ZeeT any time and delete your account in Settings → Danger zone. We can close accounts that break these Terms.
      </p>
      <H>9. Changes</H>
      <p>
        We may update these Terms. You only have to tick the agree box once, when you join. After that, when something changes, the app shows a note saying what changed, with links to read the new version. If you keep using ZeeT after an update, you agree to the new version. If you don't, you can stop using ZeeT and delete your account in Settings.
      </p>
      <H>10. Ownership</H>
      <p>
        The ZeeT app, its name, design, artwork and code belong to {OWNER}, except for open-source parts used under their own licenses (listed in Settings → About). You may not copy or re-publish the app itself. © {Math.max(2026, new Date().getFullYear())} {OWNER}. All rights reserved.
      </p>
    </>
  )
}

export function Privacy() {
  return (
    <>
      <p>
        This explains what ZeeT stores about you, why, and what you can do about it. ZeeT is run by <b>{OWNER}</b>, who is responsible for your data here. We keep as little as we can, we don't sell your data, and there are no ads or trackers.
      </p>
      <H>What we store on our servers</H>
      <ul>
        <li>
          <b>Your profile:</b> display name, username, avatar and colors, and anything you choose to add: about me, pronouns, birthday (month and day only), gamer tags, social handles, Exophase gamer cards, profile picture and banner. Friends and people in your rooms can see your profile.
        </li>
        <li>
          <b>Account:</b> a private sign-in ID, and if you set one, a scrambled (hashed) version of your password. We never see your actual password.
        </li>
        <li>
          <b>Age group:</b> we ask your birthday once to check your age. We don't keep the date, only whether you're 13-17 or 18+. Only you can see it.
        </li>
        <li>
          <b>Crash reports:</b> when the app breaks, the error text, where in the code it happened, the screen, app version and your phone and browser type. They're linked to your account ID only to count how many people are affected; staff don't see who. Deleted 60 days after the crash last happened.
        </li>
        <li>
          <b>Your activity in the app:</b> friends, blocks, rooms and groups you're in, board posts and reactions, event RSVPs, aura, XP, streaks, drip you own, gifts, roles and badges, badge votes you cast, scratch-off tickets and what they won, what you put into the pot (monthly pool), your Stonks company (its name, ticker and blurb, shown to everyone), and your shares and trades (only you can see them; others see each stock's price, how many shares traded, how many people hold it, and a list of recent trades that never says who made them), how many minutes you spend in calls, and how many minutes a day you have the app open (used for streaks, rewards and badges like Day One).
        </li>
        <li>
          <b>Saved messages (safety records):</b> a copy of every private message and every room chat message is saved on our servers for <b>90 days</b>, including disappearing messages. We save the text, who sent it, who it went to and when. Photos and voice notes are saved only as a note that one was sent, not the photo or audio itself. These records are put together into one file per day. Only staff with the "read transcripts" permission (admins and creators) can search or read them, only to check reports and stop abuse, and every search and download is logged so staff can't snoop without it showing. After 90 days they're deleted automatically.
        </li>
        <li>
          <b>Delivering messages:</b> while a private message waits to be delivered it also sits in a delivery box, which is emptied as soon as the other person's app picks it up. Reactions, poll votes and "Seen" receipts travel the same way (turn off read receipts in Settings if you don't want to send them). After that your messages live on your devices (and in the 90-day safety record above).
        </li>
        <li>
          <b>Chat backup (optional):</b> if you turn it on, a copy of your direct messages, photos and voice notes is encrypted on your phone and then stored on our server (Supabase) until you delete it. It is locked with a backup password only you know: we can't open it, and we can't reset the password if you forget it. We can see only that you have a backup, when it last ran, and the number, names and sizes of its files (named by month and by random-looking codes). Disappearing messages are never included. Delete it any time in Settings → Data; deleting your account deletes it too. This is separate from the 90-day safety record above, which works the same whether backup is on or off.
        </li>
        <li>
          <b>Room chat:</b> text messages, GIFs and stickers you send in a room, from its chat or from a call in it, are saved in that room on our servers for <b>30 days</b> (only the newest 500 are kept), with your name, avatar and when you sent it, so the room's members can scroll back. Only current members of the room can read them, and you won't see messages from people you've blocked. Photos sent in a call aren't saved there; they only go to the people in the call. Room chat is also in the 90-day safety record above.
        </li>
        <li>
          <b>Drip market:</b> badges you own, their serial numbers, and badge sales (who sold, who bought, the price) are visible to everyone in ZeeT.
        </li>
        <li>
          <b>Now playing:</b> what you're playing or listening to (if you turn it on), your Steam ID and Discord user ID if you link them, and your own Steam key or Spotify app ID if you add them (only you can read those).
        </li>
        <li>
          <b>Your bot and its Bot Room:</b> your bot's name, look and level, the commands you make or add from the command board, the ZeeTScript code you write, and what your bot remembers about you from its chat (you can see and delete those in its Memory tab). Also your room's layout and what you've bought for it, and room chat with your gang: those messages stay in the room for 3 days and are also kept in the 90-day safety record above. Bot care side quests save which care jobs you did each day (like oiling your bot or feeding a pet) and which rewards you claimed, so the right aura gets paid. Who's in a Bot Room right now is shown to the others there, not saved. In first person, your phone's motion sensor is only read on your device. The others in the room just get where your bot is standing and which way it's looking, live, and that isn't saved either. If you tap Talk, your voice goes directly to the others in that room (peer-to-peer, like calls, using the same relay when needed) and is never sent to or recorded by our servers.
        </li>
        <li>
          <b>Vibes and the Feed:</b> what you post (text, mood, background, up to 4 photos), who you picked to see it (Everyone on ZeeT, or only your gang), hearts and replies, and reports. A vibe set to Everyone can be seen, hearted and replied to by anyone with a ZeeT account until you delete it. 3 reports hide a vibe until staff check it.
        </li>
        <li>
          <b>Verified accounts:</b> for each social or gamer tag you verify: its name, the account ID, how it was checked and when. Codes you asked for, and which gang members you confirmed, are saved too. Sign-in tokens from Discord or Battle.net are used once and never saved. Remove one any time with Unlock in Settings.
        </li>
        <li>
          <b>Pinned links:</b> up to 4 links you choose to show on your profile.
        </li>
        <li>
          <b>Streaming and live status:</b> if you set one (or Discord shows you streaming, or ZeeT Bot sees you live on a YouTube, Twitch or TikTok account you verified), the stream title, platform and link, shown to the gang the same way as what you play or listen to. A live status you add to a vibe is saved with that vibe. Discord apps you hide as "not a game" are saved on your profile.
        </li>
        <li>
          <b>Card colors and daily spins:</b> the two colors you pick for your profile card, and how many crystal ball spins you used each day and what you won.
        </li>
        <li>
          <b>The command board:</b> commands you share, their status, a note if staff turn one down, and which staff member checked it.
        </li>
        <li>
          <b>Reports and support tickets:</b> what you write, plus any messages you choose to attach. Staff can read tickets sent to their level. The person you report never sees your report.
        </li>
        <li>
          <b>Bug reports:</b> what you write, the app version, which screen you were on, your screen size, your browser and device type, the last few app errors, and a screenshot only if you add one.
        </li>
        <li>
          <b>Phone notifications:</b> if you turn them on, the notification address your browser gives us for that device, and which alerts you want (messages and gang requests, room chats, calls, events). Notifications say who it's from and what kind it is ("New message", "sent a message", "is calling"), never the message itself. They're delivered through your phone or browser maker's push service (for example Google, Apple or Mozilla).
        </li>
        <li>
          <b>Stickers and pictures you upload:</b> profile pictures, banners, stickers you save, and bug screenshots.
        </li>
        <li>
          <b>Invites and rewards:</b> who invited you (so they can get their reward), how many people you invited, and your daily reward streak.
        </li>
        <li>
          <b>Moderation:</b> if staff mute, time out or ban you, the reason, who did it and when.
        </li>
      </ul>
      <H>What we don't store</H>
      <ul>
        <li>
          <b>Calls.</b> Video, voice and screen sharing go directly between the people in the room (peer-to-peer). They are never sent to or recorded by our servers. Free public "STUN" helpers from Google and Cloudflare are used to help devices find each other. When two devices can't connect directly (common on mobile data), the call goes through Cloudflare's relay (TURN) instead. The relay only passes the encrypted audio and video along: it can't see or hear it, and nothing is recorded. If a call can't show someone's video after 20 seconds, your app saves a short technical note about that connection (its state, the kind of route tried, browser version and Wi-Fi or mobile data, never IP addresses, audio or video) so broken calls can be fixed. Only the app owner can read these, and they are deleted after 14 days. To keep the free relay from running out, we also keep how much data each person sent through it each day (a number only), deleted after 60 days: past 2 GB in a day, that person's relayed calls go voice-only until the next day.
        </li>
        <li>
          <b>Your Spotify login.</b> It stays on your device.
        </li>
        <li>
          <b>ZeeT Net (Android app only).</b> If you turn it on, your phone links up over Bluetooth and Wi-Fi Direct with ZeeT phones nearby. Only your gang can tell it's you or read your messages; to everyone else it's locked, random-looking data, and their phones may pass it along. Your chats are saved only on the phones. If "Reach further over the internet" is on (it is unless you turn it off), a phone with internet also passes the locked messages it carries through our server for up to 24 hours, so they can reach gang members far away; we can't read them or tell who they are for, and we delete them after a day. We store one public key per phone so your gang's phones can lock messages for you. It never uses your location.
        </li>
        <li>
          <b>Drops.</b> pictures, notes and drawings you send to your gang with Drops are stored on our server (Supabase) so the people you picked can see them, in ZeeT and on their home screen widget, and are deleted after 7 days. Only you and the people you sent one to can see it. If you link the ZeeT Android app's Drops widget, we store a key for that phone and the push token Google's Firebase Cloud Messaging gives it, so the widget updates the moment someone drops on you. The push itself carries no picture or text, only a signal to check for new drops. You can turn drops off, delete drops you got, or unlink the widget any time.
        </li>
        <li>
          <b>Home screen widgets (Android app).</b> Besides Drops, you can add Chats, My stats, Who's on and Shortcuts widgets. Once you link them, the phone uses its widget key to fetch the newest messages from your rooms, your own stats, and which of your gang are online, and shows them on your home screen, where anyone holding your unlocked phone can see them. When someone writes in one of your rooms, Firebase Cloud Messaging sends the phone a signal (no text) so the Chats widget updates. Remove the widgets or unlink them any time.
        </li>
        <li>
          <b>Form coach.</b> In workout rooms you can track your form with your camera or a video. The body tracking runs on your phone; the video and body points are never sent to us, and recorded clips stay on your phone.
        </li>
        <li>
          <b>Gang map spot.</b> Only if you turn on the Gang map. Your gang sees it; spots older than a day are hidden. Nearby mode is rounded to about 1 km on your phone. if you share your spot on the Gang map and turn on &quot;Keep it fresh when closed&quot;, the ZeeT Android app keeps updating your spot while ZeeT is closed or your screen is locked, about every 2 minutes for an exact spot or 5 minutes for nearby. A notification shows the whole time it runs. Nearby stays rounded to about 1 km on your phone before it is sent. Only your gang sees it. Ghost mode or Stop in the notification ends it right away.
        </li>
        <li>
          <b>Your location.</b> Bot Room weather only uses it if you tap "Use my location". It's rounded to about 1 km, kept on your device, and sent straight from your device to Open-Meteo to get the forecast. Tap "Forget it" on the TV remote to remove it.
        </li>
      </ul>
      <H>On your device</H>
      <p>Your messages, settings, passcode and app preferences are stored in your browser so the app works fast and offline.</p>
      <H>Who helps run ZeeT</H>
      <p>
        <b>Supabase</b> (database and sign-in) and <b>Vercel</b> (website hosting) process data for us so the app can run. Vercel and Supabase keep short technical logs such as IP addresses. When you choose to use them, <b>Spotify</b>, <b>Steam</b>, <b>Discord</b> (through ZeeT Bot, or Lanyard if ZeeT Bot can't see you) and <b>YouTube</b> get the requests needed to show now-playing or videos. <b>Google Firebase Cloud Messaging</b> delivers the signal that refreshes linked ZeeT widgets on Android. Link previews load straight from the site the link is for, only after you tap Show. To verify accounts and check who is live, our servers ask <b>Discord</b>, <b>Chess.com</b>, <b>Minecraft</b>, <b>Battle.net</b>, <b>YouTube</b>, <b>TikTok</b> and <b>DecAPI</b> (for Twitch) about the account name you gave. If you join our ZeeT Chat Discord server with your Discord ID linked, <b>Discord</b> shares your status with ZeeT Bot, which runs on our own server at <b>Oracle Cloud</b> and only passes that status to ZeeT. In the Bot Room, <b>Open-Meteo</b> gets your rough location if you share it for the weather, and the <b>Internet Archive</b> streams the TV channels to your device (like any website, both see your IP address). In calls and Bot Room voice, <b>Cloudflare</b>'s relay passes the encrypted audio and video along when devices can't connect directly, and sees your IP address while it does.
      </p>
      <H>Who can see what</H>
      <p>
        Other users see your profile, your badges and what you share with them. Vibes you post to Everyone can be seen by anyone with a ZeeT account. ZeeT staff with the right permissions can see profiles, roles, app statistics, support tickets and saved messages, so they can keep the app safe. Staff actions are recorded in an audit log that the creators review. We only share data with authorities if the law requires it or someone is in danger.
      </p>
      <H>Kids</H>
      <p>ZeeT isn't for children under {MIN_AGE}. If we learn an account belongs to someone under {MIN_AGE}, we delete it.</p>
      <H>Your choices</H>
      <ul>
        <li>Edit or remove profile details any time in Settings.</li>
        <li>Hide your music and games, go invisible (ghost mode), and block people.</li>
        <li>Turn phone notifications and read receipts on or off in Settings.</li>
        <li>
          <b>Download your data</b> in Settings → Account: your profile, activity and (if you choose) the messages on that device, as one file.
        </li>
        <li>
          <b>Delete your account</b> in Settings → Danger zone. This removes your profile, the pictures you uploaded, your notification settings and the other data linked to it from our servers. Saved messages (safety records) and support tickets you were part of are kept until their normal 90-day deletion, so reports can still be checked, and then they're gone too.
        </li>
      </ul>
      <H>Changes</H>
      <p>If we change this policy in a way that matters, the app shows a note saying what changed, with a link to read the new version. You don't have to accept it again, but please give it a look.</p>
    </>
  )
}

export const DOCS: Record<DocId, () => ReactNode> = { conduct: Conduct, terms: Terms, privacy: Privacy }

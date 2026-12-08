import type { ReactNode } from 'react'

// Bump this whenever any of the three documents change in a way people should re-read.
// Everyone whose accepted version is older sees the accept screen again.
export const LEGAL_VERSION = '2026-12-08.2'
export const LEGAL_UPDATED = 'December 8, 2026'
/** what changed in this version, shown on the "please re-read" screen */
export const LEGAL_CHANGES = [
  'Messages (private messages and room chat) are now saved on our servers for 90 days so staff can check reports and stop abuse.',
  'Support tickets: report people, ask for help, and appeal, with staff who can pass things up to the creators.',
  'Badges: community votes, limited numbered runs, automatic badges for active users, and a market to trade badges for points.',
  'The app now counts how many minutes a day you have it open, to hand out badges like Day One fairly.'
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
          <b>Scams and cheating</b>: tricking people out of accounts, items, badges or money, exploiting bugs to get points, or using extra accounts to vote badges onto yourself or friends.
        </li>
        <li>
          <b>Selling for real money</b>: badges, points and accounts can only be traded inside ZeeT, for points. Never for real money or gift cards.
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
        Use <b>🚩 Report</b> on someone's profile or contact staff in <b>Settings → Support</b>. Don't send fake or spam reports. Block anyone who bothers you, and leave any room that makes you uncomfortable. If you are in danger, tell a trusted adult and contact local emergency services.
      </p>
    </>
  )
}

export function Terms() {
  return (
    <>
      <p>
        These Terms are an agreement between you and the creators of ZeeT ("we", "us"). By making an account or using ZeeT you agree to them, to our <b>Code of Conduct</b> and to our <b>Privacy Policy</b>. If you don't agree, please don't use ZeeT.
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
      <H>4. Points, flair and badges</H>
      <p>
        Points, XP, levels, flair and badges are just for fun inside ZeeT. They have no money value and can never be sold or traded for real money. Some badges are limited (only a set number will exist) and some can be traded with other people for points on the badge market: trades are final, and the market keeps a small fee. Badges handed out automatically go to people who really use the app, decided by our rules. We may change, rebalance or reset points and badges, and we can remove anything gained by cheating, extra accounts or bugs.
      </p>
      <H>5. Staff, support and moderation</H>
      <p>
        ZeeT staff can warn you, remove content, take away badges or features, or suspend or ban accounts that break the rules. To check reports, staff with permission can read saved messages (see the Privacy Policy). You can contact staff or appeal a decision in Settings → Support; support and moderators can pass a ticket up to the admins and creators. We try to be fair, but we decide what's allowed.
      </p>
      <H>6. Other services</H>
      <p>
        If you connect Spotify, Steam, Discord or YouTube, their own terms and privacy policies also apply. We aren't responsible for those services.
      </p>
      <H>7. No guarantees</H>
      <p>
        ZeeT is a free hobby project provided "as is". It might have bugs, go down, lose data, or change or stop at any time. Calls connect directly between users, so call quality depends on your internet. As far as the law allows, we aren't liable for any loss or harm from using ZeeT.
      </p>
      <H>8. Leaving</H>
      <p>
        You can stop using ZeeT any time and delete your account in Settings → Danger zone. We can close accounts that break these Terms.
      </p>
      <H>9. Changes</H>
      <p>
        We may update these Terms. If the change matters, the app will ask you to read and accept the new version before you keep going.
      </p>
    </>
  )
}

export function Privacy() {
  return (
    <>
      <p>
        This explains what ZeeT stores about you, why, and what you can do about it. We keep as little as we can, we don't sell your data, and there are no ads or trackers.
      </p>
      <H>What we store on our servers</H>
      <ul>
        <li>
          <b>Your profile:</b> display name, username, avatar and colours, and anything you choose to add: about me, pronouns, birthday, gamer tags, social handles, profile picture and banner. Friends and people in your rooms can see your profile.
        </li>
        <li>
          <b>Account:</b> a private sign-in ID, and if you set one, a scrambled (hashed) version of your password. We never see your actual password.
        </li>
        <li>
          <b>Your activity in the app:</b> friends, blocks, rooms and groups you're in, board posts and reactions, event RSVPs, points, XP, streaks, flair you own, gifts, roles and badges, badge votes you cast, how many minutes you spend in calls, and how many minutes a day you have the app open (used for streaks, rewards and badges like Day One).
        </li>
        <li>
          <b>Saved messages (safety records):</b> a copy of every private message and every room chat message is saved on our servers for <b>90 days</b>, including disappearing messages. We save the text, who sent it, who it went to and when. Photos and voice notes are saved only as a note that one was sent, not the photo or audio itself. These records are put together into one file per day. Only staff with the "read transcripts" permission (admins and creators) can search or read them, only to check reports and stop abuse, and every search and download is logged so staff can't snoop without it showing. After 90 days they're deleted automatically.
        </li>
        <li>
          <b>Delivering messages:</b> while a private message waits to be delivered it also sits in a delivery box, which is emptied as soon as the other person's app picks it up. After that your messages live on your devices (and in the 90-day safety record above).
        </li>
        <li>
          <b>Badge market:</b> badges you own, their serial numbers, and badge sales (who sold, who bought, the price) are visible to everyone in ZeeT.
        </li>
        <li>
          <b>Now playing:</b> what you're playing or listening to (if you turn it on), your Steam ID and Discord user ID if you link them, and your own Steam key or Spotify app ID if you add them (only you can read those).
        </li>
        <li>
          <b>Reports and support tickets:</b> what you write, plus any messages you choose to attach. Staff can read tickets sent to their level. The person you report never sees your report.
        </li>
      </ul>
      <H>What we don't store</H>
      <ul>
        <li>
          <b>Calls.</b> Video, voice and screen sharing go directly between the people in the room (peer-to-peer). They are never sent to or recorded by our servers. Free public "STUN" helpers from Google and Cloudflare are used to help devices find each other.
        </li>
        <li>
          <b>Your Spotify login.</b> It stays on your device.
        </li>
      </ul>
      <H>On your device</H>
      <p>Your messages, settings, passcode and app preferences are stored in your browser so the app works fast and offline.</p>
      <H>Who helps run ZeeT</H>
      <p>
        <b>Supabase</b> (database and sign-in) and <b>Vercel</b> (website hosting) process data for us so the app can run. Vercel and Supabase keep short technical logs such as IP addresses. When you choose to use them, <b>Spotify</b>, <b>Steam</b>, <b>Lanyard/Discord</b> and <b>YouTube</b> get the requests needed to show now-playing or videos.
      </p>
      <H>Who can see what</H>
      <p>
        Other users see your profile, your badges and what you share with them. ZeeT staff with the right permissions can see profiles, roles, app statistics, support tickets and saved messages, so they can keep the app safe. Staff actions are recorded in an audit log that the creators review. We only share data with authorities if the law requires it or someone is in danger.
      </p>
      <H>Kids</H>
      <p>ZeeT isn't for children under {MIN_AGE}. If we learn an account belongs to someone under {MIN_AGE}, we delete it.</p>
      <H>Your choices</H>
      <ul>
        <li>Edit or remove profile details any time in Settings.</li>
        <li>Hide your music and games, go invisible (ghost mode), and block people.</li>
        <li>
          <b>Delete your account</b> in Settings → Danger zone. This removes your profile and the data linked to it from our servers. Saved messages (safety records) and support tickets you were part of are kept until their normal 90-day deletion, so reports can still be checked, and then they're gone too.
        </li>
      </ul>
      <H>Changes</H>
      <p>If we change this policy in a way that matters, the app will ask you to read and accept it again.</p>
    </>
  )
}

export const DOCS: Record<DocId, () => ReactNode> = { conduct: Conduct, terms: Terms, privacy: Privacy }

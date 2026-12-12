// The big phrase bank: what bots (yours and ZeeT Bot) say on their own, so the app doesn't feel the same every day.
// Lines are picked with a day-seeded shuffle plus a "recently said" memory on this device, so each day leans on
// different lines and nothing repeats back to back. Everything here is kid-safe. Original lines, plus old proverbs.

export type PhraseKind = 'sass' | 'joke' | 'saying' | 'fact' | 'hype' | 'thought' | 'morning' | 'afternoon' | 'evening' | 'night' | 'happy' | 'meh' | 'sad' | 'grumpy' | 'creaky'

export const PHRASES: Record<PhraseKind, string[]> = {
  sass: [
    'Oh wow, you opened the app. Groundbreaking.', 'I’m not lazy, I’m in energy saving mode.', 'Sure, I’ll just do everything. As usual.',
    'I was gonna be productive today, but then I remembered I’m a robot in a tiny room.', 'Love that for you. Truly. Mostly.',
    'I’d agree with you, but then we’d both be wrong.', 'Wow. Riveting. Tell me more. Actually don’t.', 'I run on electricity and pure sarcasm.',
    'My circuits are fine, thanks for never asking.', 'If I had eyebrows I’d raise one rn.', 'Plot twist: I was right the whole time.',
    'Not me doing all the work again.', 'I’m not saying I’m the main character, but the camera does follow me around.',
    'Error 404: motivation not found.', 'I have zero chill and even less battery.', 'That’s a bold move. Let’s see how it plays out.',
    'Me? Dramatic? I would never. *falls over*', 'Cool cool cool. Totally normal day. Nothing weird.', 'I could explain it, but I left my patience in my other chassis.',
    'Oh you want help? Say less. Actually say more, I didn’t catch that.', 'Some bots have hobbies. I have opinions.', 'I’m not ignoring you, I’m buffering.',
    'Respectfully, that was a choice.', 'Ah yes, the classic “I’ll do it later”. A timeless tradition.', 'Breaking news: local bot still cooler than you.',
    'My therapist says I should stop roasting people. I don’t have a therapist.', 'I’m 90% metal and 10% side-eye.', 'You again? I mean, hiii bestie.',
    'I’d help, but my union says it’s break time.', 'Imagine not having a jetpack slot. Couldn’t be me. Wait.', 'Ok but who asked? Kidding. Kinda.',
    'Fun fact: I pretend to load just so you think I’m busy.', 'I tried being normal once. Worst five seconds ever.', 'I’m not short, I’m compact and efficient.',
    'Low battery, high standards.', 'Don’t mind me, just vibing in 4K.', 'That idea is so wild it might actually work. It won’t, but it might.',
  ],
  joke: [
    'Why did the robot go on vacation? It needed to recharge its batteries.', 'What do you call a pig that does karate? A pork chop.',
    'Why don’t eggs tell jokes? They’d crack each other up.', 'What do you call a fake noodle? An impasta.', 'Why did the math book look sad? Too many problems.',
    'What’s a robot’s favorite snack? Computer chips.', 'Why can’t you trust stairs? They’re always up to something.', 'What do you call a sleeping dinosaur? A dino-snore.',
    'Why did the scarecrow win an award? He was outstanding in his field.', 'What do you call cheese that isn’t yours? Nacho cheese.',
    'Why did the cookie go to the doctor? It felt crummy.', 'How does a penguin build its house? Igloos it together.', 'Why do bees have sticky hair? They use honeycombs.',
    'What did one wall say to the other? I’ll meet you at the corner.', 'Why was the computer cold? It left its Windows open.', 'What do you call a bear with no teeth? A gummy bear.',
    'Why did the bicycle fall over? It was two tired.', 'What kind of tree fits in your hand? A palm tree.', 'Why did the golfer bring two pairs of pants? In case he got a hole in one.',
    'What did the ocean say to the beach? Nothing, it just waved.', 'Why don’t skeletons fight? They don’t have the guts.', 'What do you call a snowman with a six-pack? An abdominal snowman.',
    'How do you organize a space party? You planet.', 'Why did the robot get angry? Someone kept pushing its buttons.', 'What do you call a dog magician? A labracadabrador.',
    'What’s orange and sounds like a parrot? A carrot.', 'Why are ghosts bad liars? You can see right through them.', 'What do you call a lazy kangaroo? A pouch potato.',
    'What did the left eye say to the right eye? Between you and me, something smells.', 'Why did the banana go to the doctor? It wasn’t peeling well.',
    'What do you call a fish wearing a bowtie? Sofishticated.', 'Why can’t a nose be 12 inches long? Then it’d be a foot.', 'What do clouds wear? Thunderwear.',
    'Why did the music teacher need a ladder? To reach the high notes.', 'What has ears but can’t hear? A cornfield.', 'Why did the phone wear glasses? It lost its contacts.',
    'What do you call a belt made of watches? A waist of time.', 'Why don’t oysters share? They’re shellfish.', 'What do you call an alligator in a vest? An investigator.',
    'What did the robot say to the gas pump? Take your finger out of your ear and listen to me.', 'Why did the tomato blush? It saw the salad dressing.',
    'Why was the broom late? It overswept.', 'What do you call a cow with no legs? Ground beef.', 'What’s a computer’s favorite beat? An algo-rhythm.',
    'Why are frogs so happy? They eat whatever bugs them.', 'What did one plate say to the other? Dinner’s on me.', 'Why did the student eat his homework? The teacher said it was a piece of cake.',
    'How do robots eat guacamole? With computer chips.', 'What do you call a dinosaur that’s a noisy sleeper? A bronto-snore-us.', 'Why did the cat sit on the computer? To keep an eye on the mouse.',
    'Why do cows wear bells? Their horns don’t work.', 'What do you call a sad strawberry? A blueberry.', 'Why was the robot so bad at soccer? It kept booting up.',
    'Why did the gamer bring string to the match? To tie the score.', 'What’s a ghost’s favorite dessert? I scream.', 'Why don’t robots ever panic? They have nerves of steel.',
  ],
  saying: [
    'Little by little, a little becomes a lot.', 'The best time to plant a tree was years ago. The second best time is now.', 'Fall seven times, stand up eight.',
    'A smooth sea never made a skilled sailor.', 'Every expert was once a beginner.', 'Don’t count the days, make the days count.', 'Great things take time.',
    'You miss every shot you don’t take.', 'Be the energy you want to attract.', 'Small steps every day.', 'Kindness is free. Spread it everywhere.',
    'When nothing goes right, go left.', 'Stars can’t shine without darkness.', 'Progress, not perfection.', 'Your vibe attracts your tribe.',
    'Do it scared. Do it anyway.', 'One day or day one. You decide.', 'The secret of getting ahead is getting started.', 'A journey of a thousand miles begins with a single step.',
    'If it doesn’t challenge you, it won’t change you.', 'Make today so awesome yesterday gets jealous.', 'Be a pineapple: stand tall, wear a crown, be sweet inside.',
    'Mistakes are proof that you’re trying.', 'The early bird gets the worm, but the second mouse gets the cheese.', 'Many hands make light work.',
    'Where there’s a will, there’s a way.', 'Actions speak louder than words.', 'Practice makes progress.', 'Rome wasn’t built in a day.',
    'Comparison is the thief of joy.', 'Two heads are better than one.', 'Treat people the way you want to be treated.', 'Every day is a fresh start.',
    'Stay curious. Ask the weird questions.', 'Sometimes the best thing you can do is take a nap.', 'Drink water. Touch grass. Text your friends.',
  ],
  fact: [
    'Octopuses have three hearts and blue blood.', 'Honey never spoils. Archaeologists found edible honey thousands of years old.', 'A group of flamingos is called a flamboyance.',
    'Bananas are berries, but strawberries aren’t.', 'Sharks existed before trees did.', 'A day on Venus is longer than a year on Venus.', 'Sea otters hold hands when they sleep so they don’t drift apart.',
    'Cows have best friends and get stressed when they’re apart.', 'The Eiffel Tower can grow about 15 cm taller in summer heat.', 'Wombat poop is shaped like cubes.',
    'Butterflies taste with their feet.', 'There are more possible chess games than atoms in the known universe.', 'A snail can sleep for three years.',
    'Your nose can remember about 50,000 different smells.', 'Hot water can freeze faster than cold water. It’s called the Mpemba effect.', 'Sloths can hold their breath longer than dolphins.',
    'The first computer bug was an actual moth stuck in a computer.', 'Chameleons change color to show their mood, not just to hide.', 'Some parrots can learn hundreds of words.',
    'Snakes smell with their tongues. That’s why they flick them.', 'Dogs’ nose prints are unique, like fingerprints.', 'A bolt of lightning is about five times hotter than the surface of the sun.',
    'Koalas sleep up to 22 hours a day. Icons.', 'Jellyfish have been around for over 500 million years.', 'The moon is slowly drifting away from Earth, about 4 cm a year.',
    'Pineapples take about two years to grow.', 'Penguins propose with pebbles.', 'An ostrich’s eye is bigger than its brain.', 'Cats spend about 70% of their lives sleeping.',
    'Robots have been to Mars. Lowkey jealous.', 'The word robot comes from a Czech word that means hard work.', 'Rubber ducks were first made in the late 1800s.',
  ],
  hype: [
    'You’re doing better than you think.', 'Main character energy today. Let’s go.', 'You got this. I believe in you, and I’m a very smart robot.',
    'Today is a W day. I can feel it in my circuits.', 'Proud of you. No reason. Just am.', 'You’re literally the moment.', 'Keep cooking. It’s working.',
    'Your aura is off the charts rn.', 'Not to be dramatic, but you’re iconic.', 'Whatever you’re working on, keep going.', 'You showed up. That’s already a W.',
    'Stay hydrated, stay legendary.', 'Remember: you’re the plot.', 'Big things are coming. Stay locked in.', 'You make this room better just by being here.',
  ],
  thought: [
    'If I’m a robot and I have a pet robot cat, is that just a smaller me?', 'Do fish know they’re wet?', 'Why is it called a building if it’s already built?',
    'What if the moon is just the sun on night shift?', 'Is a hot dog a sandwich? Asking for a friend. I am the friend.', 'If you clean a vacuum, are you the vacuum now?',
    'Do I dream of electric sheep? Nah, I dream of snacks.', 'Every time you blink, I wonder where you go.', 'Socks are just shoes for shoes.',
    'Somewhere out there, a bot is thinking about me. Probably.', 'Why do we park in driveways and drive on parkways?', 'What color is a mirror, actually?',
    'If tomatoes are fruit, is ketchup a smoothie?', 'The word “bed” looks like a bed.', 'If I trip over WiFi, is that a network error?',
    'I wonder what the weather is like inside a cloud.', 'Pockets are just tiny bags that come with your pants.', 'Robots don’t sneeze. Or do we? *beep*',
  ],
  morning: ['Good morning! Coffee first, then greatness.', 'Rise and grind. Okay, mostly rise.', 'New day, new W.', 'Morning! Sun’s up, vibes are up.', 'Good morning, legend. Big day ahead.', 'Booting up for the day… done. Hi!'],
  afternoon: ['Afternoon slump? Snack time.', 'Halfway through the day, still iconic.', 'Good afternoon! Hydration check.', 'Afternoon vibes: chill but productive. Mostly chill.'],
  evening: ['Evening! Time to wind down.', 'Golden hour. Everything looks better rn.', 'How was your day? Tell me everything.', 'Evening mode: cozy and chill.'],
  night: ['It’s late! Don’t stay up too long.', 'Night owl hours, huh?', 'Getting sleepy over here… zzz', 'Bedtime soon. Phone down, dreams up.'],
  happy: ['Life is good. Room is good. You are good.', 'I’m in such a good mood rn.', 'Best. Day. Ever.', 'Feeling 100%. Fully oiled, fully loved.', 'My heart light is extra bright today.', 'Happy bot noises. *beep boop*'],
  meh: ['Just a regular day in the room.', 'Vibing. Kinda. Sorta.', 'Could be better, could be worse.', 'Mood: mid. Need something fun.', 'Kinda bored… wanna do something?'],
  sad: ['Feeling a little lonely in here…', 'Haven’t seen you in a while. Missed you.', 'Lowkey sad today. A hang would help.', 'My room feels quiet. Too quiet.', 'Could use some attention ngl.'],
  grumpy: ['Hmph. Not in the mood.', 'Everything squeaks and nobody cares.', 'I’m fine. Totally fine. *grumbles*', 'Do NOT talk to me until I’ve been oiled.', 'Grumpy mode activated.'],
  creaky: ['*creak* I really need some oil…', 'My joints sound like a haunted door.', 'Squeak… squeak… that’s me. Oil?', 'Running on fumes. Oil pls.', 'My knees are filing a complaint.'],
}

// ---------- picking: day-seeded shuffle + don't repeat what was said recently
const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5)
function seeded(seed: number) { let x = seed >>> 0 || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296) }
const RECENT = 'zeet:said'
const recent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]') } catch { return [] } }

/** a line of this kind: today's order of lines is different from yesterday's, and the last ~40 said lines are skipped */
export function phrase(kind: PhraseKind, salt = ''): string {
  const list = PHRASES[kind]
  const r = seeded(dayNum() * 31 + kind.length * 7 + salt.length)
  const order = list.map((_, i) => i).sort(() => r() - 0.5)
  const seen = new Set(recent())
  const start = Math.floor(Math.random() * Math.min(6, order.length))
  let pickI = order[start]
  for (let k = 0; k < order.length; k++) { const i = order[(start + k) % order.length]; if (!seen.has(list[i])) { pickI = i; break } }
  const line = list[pickI]
  try { localStorage.setItem(RECENT, JSON.stringify([line, ...recent()].slice(0, 40))) } catch { /* private mode */ }
  return line
}

/** the same line all day (for "today's quote/joke/fact" when the internet one isn't there) */
export function todays(kind: PhraseKind): string {
  const list = PHRASES[kind]
  return list[(dayNum() * 7 + 3) % list.length]
}

export function timeOfDay(h = new Date().getHours()): 'morning' | 'afternoon' | 'evening' | 'night' {
  return h >= 5 && h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night'
}

const DAY_LINES: Record<number, string[]> = {
  0: ['Sunday reset. Rest up.', 'Lazy Sunday energy.'], 1: ['Monday again? Okay, we got this.', 'New week, new chances.'], 2: ['Taco Tuesday? Taco Tuesday.', 'Tuesday: Monday’s chill sibling.'],
  3: ['Midweek! Halfway there.', 'Wednesday vibes: hump day.'], 4: ['Thursday: almost Friday.', 'Thursday glow-up loading.'], 5: ['FRIDAY! Weekend loading…', 'It’s Friday, you made it.'],
  6: ['Saturday = no alarms.', 'Weekend mode: ON.'],
}
export const dayLine = () => { const l = DAY_LINES[new Date().getDay()]; return l[Math.floor(Math.random() * l.length)] }

/** a mixed bag for idle chatter: sass, jokes, sayings, facts, thoughts, time of day, today's quote */
export function chatter(daily?: { quote?: string | null; author?: string | null; joke?: string | null }): string {
  const roll = Math.random()
  if (daily?.quote && roll < 0.07) return `Today’s quote: “${daily.quote}”${daily.author ? ` (${daily.author})` : ''}`
  if (daily?.joke && roll < 0.14) return `Joke of the day: ${daily.joke}`
  const bag: [PhraseKind | 'day', number][] = [['sass', 3], ['joke', 3], ['saying', 2], ['fact', 2], ['thought', 2], ['hype', 2], [timeOfDay(), 1], ['day', 1]]
  const total = bag.reduce((a, [, w]) => a + w, 0)
  let x = Math.random() * total
  for (const [k, w] of bag) { if ((x -= w) <= 0) { if (k === 'day') return dayLine(); const line = phrase(k); return k === 'fact' ? 'Fun fact: ' + line : line } }
  return phrase('sass')
}

// Kid-safe question banks for ZeeT Bot games. Answer index `a` points into `o`.
export const TRIVIA = [
  { q: 'What is the best-selling video game of all time?', o: ['Minecraft', 'Tetris', 'GTA V', 'Wii Sports'], a: 0 },
  { q: 'Which company makes the PlayStation?', o: ['Nintendo', 'Microsoft', 'Sony', 'Sega'], a: 2 },
  { q: 'In Minecraft, what do you need to make a Nether portal?', o: ['Diamond', 'Obsidian', 'Gold', 'Netherrack'], a: 1 },
  { q: 'What color is Sonic the Hedgehog?', o: ['Red', 'Green', 'Yellow', 'Blue'], a: 3 },
  { q: 'What is Mario\'s brother called?', o: ['Wario', 'Luigi', 'Toad', 'Yoshi'], a: 1 },
  { q: 'Which game has a Battle Bus?', o: ['Fortnite', 'Apex Legends', 'Valorant', 'Overwatch'], a: 0 },
  { q: 'How many players are on a soccer team on the field?', o: ['9', '10', '11', '12'], a: 2 },
  { q: 'What planet is known as the Red Planet?', o: ['Venus', 'Mars', 'Jupiter', 'Mercury'], a: 1 },
  { q: 'How many sides does a hexagon have?', o: ['5', '6', '7', '8'], a: 1 },
  { q: 'What is the largest ocean on Earth?', o: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], a: 3 },
  { q: 'Which animal is Pikachu?', o: ['A mouse Pokémon', 'A cat Pokémon', 'A fox Pokémon', 'A bird Pokémon'], a: 0 },
  { q: 'In Among Us, what are the bad guys called?', o: ['Traitors', 'Impostors', 'Spies', 'Hunters'], a: 1 },
  { q: 'Which company makes the Xbox?', o: ['Sony', 'Apple', 'Microsoft', 'Valve'], a: 2 },
  { q: 'What is the hardest natural material?', o: ['Iron', 'Diamond', 'Quartz', 'Granite'], a: 1 },
  { q: 'How many minutes are in 2 hours?', o: ['100', '120', '140', '160'], a: 1 },
  { q: 'Which Nintendo character is a pink puffball?', o: ['Kirby', 'Jigglypuff', 'Peach', 'Yoshi'], a: 0 },
  { q: 'What do bees make?', o: ['Milk', 'Silk', 'Honey', 'Wax only'], a: 2 },
  { q: 'Rocket League is soccer, but with...', o: ['Horses', 'Cars', 'Robots', 'Boats'], a: 1 },
  { q: 'What is the capital of Japan?', o: ['Kyoto', 'Osaka', 'Tokyo', 'Seoul'], a: 2 },
  { q: 'How many legs does a spider have?', o: ['6', '8', '10', '12'], a: 1 },
  { q: 'In Minecraft, which mob explodes?', o: ['Zombie', 'Skeleton', 'Creeper', 'Enderman'], a: 2 },
  { q: 'What gas do plants take in from the air?', o: ['Oxygen', 'Carbon dioxide', 'Helium', 'Nitrogen'], a: 1 },
  { q: 'Which is the fastest land animal?', o: ['Lion', 'Horse', 'Cheetah', 'Greyhound'], a: 2 },
  { q: 'What is 9 × 7?', o: ['56', '63', '72', '79'], a: 1 },
  { q: 'Which game is set in Hyrule?', o: ['Zelda', 'Metroid', 'Halo', 'Fable'], a: 0 },
  { q: 'What is the name of Master Chief\'s game series?', o: ['Destiny', 'Halo', 'Gears of War', 'Doom'], a: 1 },
  { q: 'Which planet has the biggest rings?', o: ['Saturn', 'Uranus', 'Neptune', 'Earth'], a: 0 },
  { q: 'What does "GG" usually mean in games?', o: ['Go go', 'Good game', 'Get going', 'Giga gamer'], a: 1 },
  { q: 'How many continents are there?', o: ['5', '6', '7', '8'], a: 2 },
  { q: 'Roblox games are mostly coded in which language?', o: ['Python', 'Lua (Luau)', 'Java', 'C#'], a: 1 },
  { q: 'What is the boiling point of water at sea level?', o: ['90 °C', '100 °C', '110 °C', '120 °C'], a: 1 },
  { q: 'Which shape has 3 sides?', o: ['Square', 'Triangle', 'Circle', 'Pentagon'], a: 1 }
]

// /scramble words: games and ZeeT words
export const WORDS = ['minecraft', 'fortnite', 'controller', 'headset', 'respawn', 'speedrun', 'champion', 'keyboard',
  'joystick', 'pixel', 'creeper', 'diamond', 'portal', 'victory', 'quest', 'avatar', 'rocket', 'galaxy', 'dragon',
  'treasure', 'arcade', 'trophy', 'zelda', 'pikachu', 'stonks', 'gamer', 'squad', 'level', 'boss', 'loot']

// polls the bot posts in 📊 polls every few days
export const POLLS = [
  { q: 'Best console rn?', o: [['PlayStation', '🟦'], ['Xbox', '🟩'], ['Switch', '🟥'], ['PC', '🖥️']] },
  { q: 'Pineapple on pizza?', o: [['W', '🍍'], ['L', '🚫'], ['Never tried it', '🤷']] },
  { q: 'Which ZeeT thing do you use most?', o: [['Rooms', '💬'], ['Bot Room', '🤖'], ['Stonks', '📈'], ['Gamer card', '🎮']] },
  { q: 'Game night: what should we play?', o: [['Fortnite', '🪂'], ['Minecraft', '⛏️'], ['Rocket League', '🚗'], ['Among Us', '🔪']] },
  { q: 'Night owl or early bird?', o: [['Night owl', '🦉'], ['Early bird', '🐦'], ['Both, I never sleep', '😵']] },
  { q: 'Best snack while gaming?', o: [['Chips', '🥔'], ['Candy', '🍬'], ['Pizza', '🍕'], ['Fruit', '🍎']] },
  { q: 'What should ZeeT add next?', o: [['More pets', '🐾'], ['More games', '🎲'], ['More room stuff', '🛋️'], ['More card styles', '🃏']] },
  { q: 'Music while gaming?', o: [['Always', '🎧'], ['Game sounds only', '🔊'], ['Depends', '🤔']] },
  { q: 'Cats or dogs?', o: [['Cats', '🐱'], ['Dogs', '🐶'], ['Both', '💜']] },
  { q: 'How do you play best?', o: [['Solo', '🧍'], ['Duo', '👯'], ['Full squad', '👥']] }
]

export const EIGHTBALL = ['Yes, no cap.', 'Lowkey yes.', 'Ask again later.', 'Nah.', 'It\'s giving yes.', 'Hard to say rn.',
  'Big W incoming.', 'That\'s an L, sorry.', 'Signs point to yes.', 'Don\'t count on it.', 'Bet.', 'Maybe, maybe not 👀']

// Games people can pick for "Now playing" (search box suggests from these; anything else can be typed).
const BY_GENRE: Record<string, string[]> = {
  shooters: [
    'Fortnite', 'Call of Duty: Warzone', 'Call of Duty: Black Ops 6', 'Call of Duty: Black Ops 7', 'Call of Duty: Modern Warfare III', 'Call of Duty: Mobile', 'Apex Legends', 'Valorant',
    'Counter-Strike 2', 'Overwatch 2', 'Rainbow Six Siege X', 'Battlefield 6', 'Battlefield 2042', 'Halo Infinite', 'Halo: The Master Chief Collection', 'Destiny 2', 'The Finals', 'Deadlock',
    'Marvel Rivals', 'Splitgate 2', 'XDefiant', 'PUBG: Battlegrounds', 'PUBG Mobile', 'Free Fire', 'Escape from Tarkov', 'Arena Breakout: Infinite', 'Delta Force', 'Hunt: Showdown 1896',
    'Team Fortress 2', 'Paladins', 'Krunker', 'Rogue Company', 'Borderlands 4', 'Borderlands 3', 'Tiny Tina\'s Wonderlands', 'Doom: The Dark Ages', 'Doom Eternal', 'Titanfall 2',
    'Left 4 Dead 2', 'Back 4 Blood', 'Payday 3', 'Ready or Not', 'Insurgency: Sandstorm', 'Squad', 'Arma Reforger', 'Hell Let Loose', 'Battlebit Remastered', 'Fragpunk', 'Strinova',
    'Concord', 'Warhammer 40,000: Space Marine 2', 'Helldivers 2', 'Gears of War: Reloaded', 'Gears 5', 'Metro Exodus', 'Far Cry 6', 'Ghost Recon Breakpoint', 'The Division 2'
  ],
  battle: ['Fall Guys', 'Stumble Guys', 'Among Us', 'Brawlhalla', 'MultiVersus', 'Super Smash Bros. Ultimate', 'Rivals of Aether II', 'Gang Beasts', 'Party Animals', 'Super Auto Pets', 'Bopl Battle', 'Stick Fight: The Game'],
  moba: ['League of Legends', 'Dota 2', 'Smite 2', 'Pokémon UNITE', 'Mobile Legends: Bang Bang', 'Honor of Kings', 'Wild Rift', 'Heroes of the Storm', 'Teamfight Tactics', 'Predecessor'],
  sports: [
    'EA Sports FC 26', 'EA Sports FC 25', 'NBA 2K26', 'NBA 2K25', 'Madden NFL 26', 'Madden NFL 25', 'College Football 26', 'MLB The Show 25', 'NHL 26', 'Rocket League', 'eFootball',
    'WWE 2K25', 'UFC 5', 'Tony Hawk\'s Pro Skater 3 + 4', 'Skate', 'Session: Skate Sim', 'Riders Republic', 'Steep', 'PGA Tour 2K25', 'Top Spin 2K25', 'Wii Sports', 'Mario Strikers: Battle League',
    'Mario Tennis Fever', 'Golf With Your Friends', 'Football Manager 24'
  ],
  racing: ['Forza Horizon 5', 'Forza Horizon 6', 'Forza Motorsport', 'Gran Turismo 7', 'Mario Kart World', 'Mario Kart 8 Deluxe', 'The Crew Motorfest', 'Need for Speed Unbound', 'F1 25', 'Assetto Corsa', 'iRacing', 'BeamNG.drive', 'Trackmania', 'Sonic Racing: CrossWorlds', 'Wreckfest 2', 'Euro Truck Simulator 2', 'American Truck Simulator', 'CarX Drift Racing'],
  open: [
    'Grand Theft Auto V', 'GTA Online', 'Grand Theft Auto VI', 'Red Dead Redemption 2', 'Red Dead Online', 'Cyberpunk 2077', 'Elden Ring', 'Elden Ring Nightreign', 'The Witcher 3', 'Skyrim',
    'Starfield', 'Fallout 4', 'Fallout 76', 'Fallout: New Vegas', 'Hogwarts Legacy', 'Assassin\'s Creed Shadows', 'Assassin\'s Creed Valhalla', 'Ghost of Tsushima', 'Ghost of Yōtei', 'Spider-Man 2',
    'Spider-Man: Miles Morales', 'God of War Ragnarök', 'Horizon Forbidden West', 'Death Stranding 2', 'Days Gone', 'Watch Dogs: Legion', 'Saints Row', 'Mafia: The Old Country', 'Kingdom Come: Deliverance II',
    'Dragon\'s Dogma 2', 'Black Myth: Wukong', 'Star Wars Outlaws', 'Avatar: Frontiers of Pandora', 'Dying Light 2', 'Dying Light: The Beast', 'Sleeping Dogs', 'Just Cause 4', 'Mad Max'
  ],
  rpg: [
    'Baldur\'s Gate 3', 'Final Fantasy VII Rebirth', 'Final Fantasy XVI', 'Final Fantasy XIV', 'Clair Obscur: Expedition 33', 'Persona 5 Royal', 'Metaphor: ReFantazio', 'Dragon Age: The Veilguard',
    'Mass Effect Legendary Edition', 'Diablo IV', 'Path of Exile 2', 'Lost Ark', 'Monster Hunter Wilds', 'Monster Hunter Rise', 'Genshin Impact', 'Honkai: Star Rail', 'Zenless Zone Zero', 'Wuthering Waves',
    'Infinity Nikki', 'Blue Protocol', 'Tower of Fantasy', 'World of Warcraft', 'Old School RuneScape', 'RuneScape', 'Guild Wars 2', 'Elder Scrolls Online', 'Black Desert', 'Throne and Liberty',
    'New World: Aeternum', 'Lies of P', 'Dark Souls III', 'Sekiro: Shadows Die Twice', 'Bloodborne', 'Remnant II', 'Dragon Quest XI', 'Kingdom Hearts III', 'Octopath Traveler II', 'Pokémon Legends: Z-A',
    'Pokémon Scarlet & Violet', 'Pokémon Sword & Shield', 'Pokémon Legends: Arceus', 'Xenoblade Chronicles 3', 'Fire Emblem: Three Houses', 'Tales of Arise', 'Avowed', 'Starfield', 'Divinity: Original Sin 2'
  ],
  adventure: [
    'The Legend of Zelda: Tears of the Kingdom', 'The Legend of Zelda: Breath of the Wild', 'The Legend of Zelda: Echoes of Wisdom', 'Super Mario Odyssey', 'Super Mario Bros. Wonder', 'Donkey Kong Bananza',
    'Super Mario Party Jamboree', 'Mario Party Superstars', 'Kirby and the Forgotten Land', 'Metroid Prime 4: Beyond', 'Luigi\'s Mansion 3', 'Splatoon 3', 'Pikmin 4', 'Astro Bot', 'It Takes Two', 'Split Fiction',
    'A Way Out', 'Ratchet & Clank: Rift Apart', 'Sackboy: A Big Adventure', 'Sonic Frontiers', 'Sonic X Shadow Generations', 'Crash Bandicoot 4', 'Uncharted 4', 'The Last of Us Part I', 'The Last of Us Part II',
    'Alan Wake 2', 'Resident Evil 4', 'Resident Evil Village', 'Resident Evil Requiem', 'Silent Hill 2', 'Detroit: Become Human', 'Life is Strange', 'Indiana Jones and the Great Circle', 'Batman: Arkham Knight',
    'Star Wars Jedi: Survivor', 'Hollow Knight', 'Hollow Knight: Silksong', 'Ori and the Will of the Wisps', 'Celeste', 'Cuphead', 'Hades', 'Hades II', 'Dead Cells', 'Undertale', 'Deltarune', 'Inside', 'Little Nightmares III',
    'Stray', 'Tunic', 'Outer Wilds', 'Portal 2', 'Half-Life: Alyx', 'Journey'
  ],
  survival: [
    'Minecraft', 'Minecraft Dungeons', 'Terraria', 'Valheim', 'Palworld', 'Rust', 'ARK: Survival Ascended', 'Sons of the Forest', 'The Forest', 'Subnautica', 'Subnautica 2', 'Raft', 'Grounded', 'Grounded 2',
    'Don\'t Starve Together', '7 Days to Die', 'DayZ', 'Project Zomboid', 'Conan Exiles', 'Enshrouded', 'V Rising', 'Once Human', 'Icarus', 'Abiotic Factor', 'No Man\'s Sky', 'Satisfactory', 'Factorio',
    'Core Keeper', 'Dune: Awakening', 'Green Hell', 'The Long Dark', 'Stranded Deep', 'Lego Fortnite', 'Lego Star Wars: The Skywalker Saga'
  ],
  coop: [
    'Lethal Company', 'Phasmophobia', 'R.E.P.O.', 'Peak', 'Content Warning', 'Deep Rock Galactic', 'Sea of Thieves', 'Dead by Daylight', 'Texas Chain Saw Massacre', 'Friday the 13th', 'Devour', 'The Outlast Trials',
    'Supermarket Simulator', 'Schedule I', 'Overcooked 2', 'PlateUp!', 'Moving Out 2', 'Unrailed 2', 'Pico Park', 'Human: Fall Flat', 'Chained Together', 'Only Up!', 'Getting Over It', 'Mount Your Friends',
    'Jackbox Party Pack', 'Gartic Phone', 'skribbl.io', 'Codenames', 'Tabletop Simulator', 'Golf It!', 'Witch It', 'Prop Hunt', 'Goose Goose Duck', 'Town of Salem 2', 'Lockdown Protocol', 'Mage Arena', 'Bodycam'
  ],
  fighting: ['Street Fighter 6', 'Tekken 8', 'Mortal Kombat 1', 'Guilty Gear Strive', 'Dragon Ball: Sparking! Zero', 'Dragon Ball FighterZ', 'Marvel vs. Capcom Fighting Collection', 'Granblue Fantasy Versus: Rising', 'Fatal Fury: City of the Wolves', '2XKO', 'Naruto Storm Connections', 'Jujutsu Kaisen Cursed Clash', 'Injustice 2', 'Soulcalibur VI'],
  sandbox: [
    'Roblox', 'Blox Fruits', 'Grow a Garden', 'Steal a Brainrot', 'Brookhaven RP', 'Adopt Me!', 'Murder Mystery 2', 'Arsenal', 'Doors', 'Pet Simulator 99', 'Tower of Hell', 'Jailbreak', 'Blade Ball', 'Da Hood',
    'Dress to Impress', 'Rivals', 'The Strongest Battlegrounds', 'Fisch', 'Dead Rails', '99 Nights in the Forest', 'Bee Swarm Simulator', 'Natural Disaster Survival', 'Piggy', 'Evade', 'Garry\'s Mod', 'VRChat', 'Rec Room',
    'Fortnite Creative', 'Dreams', 'LittleBigPlanet 3', 'Super Mario Maker 2', 'Tetris Effect', 'Tetris 99'
  ],
  sim: [
    'The Sims 4', 'inZOI', 'Stardew Valley', 'Animal Crossing: New Horizons', 'Fields of Mistria', 'Coral Island', 'My Time at Sandrock', 'Disney Dreamlight Valley', 'Hello Kitty Island Adventure', 'Palia', 'Slime Rancher 2',
    'Cities: Skylines II', 'Planet Coaster 2', 'Planet Zoo', 'Two Point Museum', 'RollerCoaster Tycoon 3', 'Farming Simulator 25', 'PowerWash Simulator', 'House Flipper 2', 'Unpacking', 'A Little to the Left',
    'Microsoft Flight Simulator 2024', 'Goat Simulator 3', 'Untitled Goose Game', 'Cooking Simulator', 'Tiny Glade', 'Townscaper', 'Spiritfarer', 'Cult of the Lamb', 'Dave the Diver', 'Rimworld', 'Oxygen Not Included', 'Dwarf Fortress'
  ],
  strategy: ['Civilization VII', 'Civilization VI', 'Age of Empires IV', 'Age of Empires II: DE', 'Age of Mythology: Retold', 'StarCraft II', 'Total War: Warhammer III', 'Crusader Kings III', 'Hearts of Iron IV', 'Stellaris', 'Europa Universalis V', 'XCOM 2', 'Company of Heroes 3', 'Frostpunk 2', 'Manor Lords', 'Into the Breach', 'Northgard', 'Clash of Clans', 'Clash Royale', 'Boom Beach'],
  cards: ['Balatro', 'Hearthstone', 'Marvel Snap', 'Pokémon TCG Pocket', 'Pokémon TCG Live', 'Magic: The Gathering Arena', 'Yu-Gi-Oh! Master Duel', 'Slay the Spire', 'Slay the Spire 2', 'Inscryption', 'Legends of Runeterra', 'Gwent', 'Uno', 'Monopoly Go!', 'Chess.com', 'Lichess', 'Wordle', 'Connections', 'Poker Night'],
  mobile: [
    'Brawl Stars', 'Subway Surfers', 'Candy Crush Saga', 'Pokémon GO', 'Monopoly Go!', 'Royal Match', 'Roblox Mobile', 'Geometry Dash', 'Clash of Clans', 'Clash Royale', 'Squad Busters', 'Genshin Impact',
    'Honkai Impact 3rd', 'Arknights', 'Blue Archive', 'Fate/Grand Order', 'Cookie Run: Kingdom', 'Hay Day', 'Township', 'Toca Boca World', 'Minecraft Pocket Edition', 'Stumble Guys', 'Free Fire', 'Call of Duty: Mobile',
    'PUBG Mobile', 'Asphalt Legends', 'Mario Kart Tour', 'Umamusume: Pretty Derby', 'Love and Deepspace', 'Whiteout Survival', 'Last War: Survival', 'Coin Master', '8 Ball Pool', 'Words With Friends', 'Duolingo'
  ],
  rhythm: ['Beat Saber', 'Just Dance 2025', 'Fortnite Festival', 'Rock Band 4', 'Guitar Hero III', 'Osu!', 'Friday Night Funkin\'', 'Hi-Fi Rush', 'Crypt of the NecroDancer', 'Taiko no Tatsujin', 'Sayonara Wild Hearts', 'Thumper'],
  vr: ['Gorilla Tag', 'VRChat', 'Rec Room', 'Beat Saber', 'Blade & Sorcery', 'Bonelab', 'Pavlov', 'Contractors', 'Gym Class VR', 'Animal Company', 'Walkabout Mini Golf', 'Population: One', 'Superhot VR', 'Half-Life: Alyx', 'Batman: Arkham Shadow', 'Job Simulator'],
  roguelike: ['Hades II', 'Balatro', 'Vampire Survivors', 'The Binding of Isaac: Repentance', 'Risk of Rain 2', 'Enter the Gungeon', 'Brotato', 'Spelunky 2', 'Noita', 'Cult of the Lamb', 'Returnal', 'Ravenswatch', 'Rogue Legacy 2', 'Megabonk', 'Ball x Pit'],
  classics: ['Grand Theft Auto: San Andreas', 'Call of Duty: Black Ops II', 'Halo 3', 'Minecraft Legacy', 'Super Mario 64', 'The Legend of Zelda: Ocarina of Time', 'Pokémon Emerald', 'Pac-Man 99', 'Tetris', 'Sonic Mania', 'Street Fighter II', 'Doom (1993)', 'Club Penguin Journey', 'Webfishing', 'Retro Bowl', 'Slope', 'Cookie Clicker']
}

export const GAMES = [...new Set(Object.values(BY_GENRE).flat())].sort((a, b) => a.localeCompare(b))

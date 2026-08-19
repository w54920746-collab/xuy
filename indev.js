const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const pvp = require('mineflayer-pvp').plugin;
const autoeat = require('mineflayer-auto-eat').plugin;
const radar = require('mineflayer-radar'); 
const GoalFollow = goals.GoalFollow;

const MC_VERSION = '1.21.11'; 
const mcData = require('minecraft-data')(MC_VERSION); 

const botsData = [
    { username: 'Alpha_Defender', port: 25565 },
    { username: 'Beta_Defender', port: 25565 }
];

const botNames = botsData.map(b => b.username);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// --- ОЦЕНКА ОРУЖИЯ ---
function getWeaponScore(itemName) {
    let score = 0;
    if (itemName.includes('netherite')) score = 6;
    else if (itemName.includes('diamond')) score = 5;
    else if (itemName.includes('iron')) score = 4;
    else if (itemName.includes('stone')) score = 3;
    else if (itemName.includes('golden')) score = 2;
    else if (itemName.includes('wooden')) score = 1;

    if (itemName.includes('spear')) score += 0.5;
    return score;
}

// --- ЧАТ С ЗАДЕРЖКОЙ ---
async function humanChat(bot, message) {
    if (!bot.isValid) return;
    const reactionTime = 400 + Math.random() * 400; 
    const typingTime = message.length * (70 + Math.random() * 50); 
    await delay(reactionTime + typingTime);
    if (bot.isValid && bot.health > 0) bot.chat(message);
}

// --- ПОИСК ИЛИ СОЗДАНИЕ ВЕРСТАКА ---
async function getOrCreateCraftingTable(bot) {
    if (!bot.isValid) return null;

    let craftingTable = bot.findBlock({
        matching: mcData.blocksByName.crafting_table.id,
        maxDistance: 32
    });

    if (craftingTable) {
        try {
            await bot.pathfinder.goto(new goals.GoalNear(craftingTable.position.x, craftingTable.position.y, craftingTable.position.z, 2));
            return craftingTable;
        } catch (e) {
            return null;
        }
    }

    let tableItem = bot.inventory.items().find(item => item.name === 'crafting_table');
    
    if (!tableItem && bot.isValid) {
        const planks = bot.inventory.items().find(item => item.name.includes('planks'));
        if (planks && planks.count >= 4) {
            const tableRecipe = bot.recipesFor(mcData.itemsByName.crafting_table.id, null, 1, null)[0];
            if (tableRecipe) {
                try {
                    await bot.craft(tableRecipe, 1, null);
                    await delay(500);
                    tableItem = bot.inventory.items().find(item => item.name === 'crafting_table');
                } catch (e) {}
            }
        }
    }

    if (tableItem && bot.isValid) {
        const placePos = bot.entity.position.floored().offset(1, 0, 0);
        await placeBlockAt(bot, placePos, tableItem);
        await delay(500);
        return bot.findBlock({ matching: mcData.blocksByName.crafting_table.id, maxDistance: 5 });
    }
    return null; 
}

// --- УСТАНОВКА БЛОКА ---
async function placeBlockAt(bot, position, item) {
    if (!bot.isValid) return;
    const currentBlock = bot.blockAt(position);
    if (currentBlock && currentBlock.name !== 'air') return;

    try {
        await bot.equip(item, 'hand');
        const faces = [
            { dir: bot.util.vec3(0, -1, 0), offset: bot.util.vec3(0, 1, 0) },
            { dir: bot.util.vec3(0, 1, 0), offset: bot.util.vec3(0, -1, 0) },
            { dir: bot.util.vec3(-1, 0, 0), offset: bot.util.vec3(1, 0, 0) },
            { dir: bot.util.vec3(1, 0, 0), offset: bot.util.vec3(-1, 0, 0) },
            { dir: bot.util.vec3(0, 0, -1), offset: bot.util.vec3(0, 0, 1) },
            { dir: bot.util.vec3(0, 0, 1), offset: bot.util.vec3(0, 0, -1) }
        ];

        for (const face of faces) {
            if (!bot.isValid) return;
            const refBlock = bot.blockAt(position.plus(face.offset));
            if (refBlock && refBlock.name !== 'air') {
                await bot.placeBlock(refBlock, face.dir);
                await delay(150);
                break;
            }
        }
    } catch (err) {}
}

// --- НАБОР БРОНИ ---
async function equipBestArmor(bot) {
    if (!bot.isValid) return;
    const armorSlots = { helmet: ['helmet', 'cap'], chestplate: ['chestplate', 'tunic'], leggings: ['leggings', 'pants'], boots: ['boots'] };
    const armorScores = { netherite: 5, diamond: 4, iron: 3, chainmail: 2, golden: 1.5, leather: 1 };

    const getArmorScore = item => {
        for (const [material, val] of Object.entries(armorScores)) {
            if (item.name.includes(material)) return val;
        }
        return 0;
    };

    for (const [slot, keywords] of Object.entries(armorSlots)) {
        if (!bot.isValid) return;
        const bestArmorPiece = bot.inventory.items()
            .filter(item => keywords.some(kw => item.name.includes(kw)))
            .sort((a, b) => getArmorScore(b) - getArmorScore(a))[0];

        if (bestArmorPiece) {
            const equipped = bot.inventory.slots[bot.getEquipmentDestSlot(slot)];
            if (!equipped || getArmorScore(bestArmorPiece) > getArmorScore(equipped)) {
                try { await bot.equip(bestArmorPiece, slot); } catch (err) {}
            }
        }
    }
}

// --- ПОСТРОЙКА ДОМА (5x5) ---
async function buildRealHouse(bot) {
    if (!bot.isValid) return false;
    humanChat(bot, 'У меня накопилось дерево! Строю нормальный дом.');

    let planks = bot.inventory.items().find(item => item.name.includes('planks'));
    const logs = bot.inventory.items().find(item => item.name.includes('log'));
    
    if ((!planks || planks.count < 45) && logs && bot.isValid) {
        const planksRecipe = bot.recipesFor(mcData.itemsByName.oak_planks.id, null, 1, null)[0]; 
        if (planksRecipe) {
            try {
                await bot.craft(planksRecipe, Math.ceil((45 - (planks?.count || 0)) / 4), null);
                await delay(500);
            } catch (e) {}
        }
    }

    planks = bot.inventory.items().find(item => item.name.includes('planks'));
    if (!planks || planks.count < 40) {
        humanChat(bot, 'Блин, не хватает дерева на дом. Надо еще покопать.');
        return false;
    }

    const craftingTable = await getOrCreateCraftingTable(bot);
    if (!craftingTable || !bot.isValid) return false;

    let door = bot.inventory.items().find(item => item.name.includes('door'));
    if (!door && planks.count >= 6 && bot.isValid) {
        try {
            const table = await bot.openCraftingTable(craftingTable);
            const doorRecipe = bot.recipesFor(mcData.itemsByName.oak_door.id, null, 1, table)[0];
            if (doorRecipe) await bot.craft(doorRecipe, 1, table);
            table.close();
            await delay(500);
        } catch (e) {}
    }

    const startPos = bot.entity.position.floored().offset(1, 0, 1);
    bot.pathfinder.setGoal(null);

    for (let y = 0; y <= 3; y++) {
        for (let x = -2; x <= 2; x++) {
            for (let z = -2; z <= 2; z++) {
                if (!bot.isValid) return false;
                if ((x !== -2 && x !== 2 && z !== -2 && z !== 2) && y !== 3) continue; 
                const targetPos = startPos.offset(x, y, z);
                if (x === 0 && z === -2 && (y === 0 || y === 1)) continue;

                if (((x === -2 && z === 0) || (x === 2 && z === 0)) && (y === 1 || y === 2)) {
                    const glass = bot.inventory.items().find(item => item.name.includes('glass'));
                    if (glass) { await placeBlockAt(bot, targetPos, glass); continue; }
                }
                const blockToPlace = bot.inventory.items().find(item => item.name.includes('planks'));
                if (blockToPlace) await placeBlockAt(bot, targetPos, blockToPlace);
            }
        }
    }

    if (!bot.isValid) return false;

    door = bot.inventory.items().find(item => item.name.includes('door'));
    if (door) await placeBlockAt(startPos.offset(0, 0, -2), door);

    const torch = bot.inventory.items().find(item => item.name.includes('torch'));
    if (torch) await placeBlockAt(startPos.offset(0, 1, 0), torch);

    const wool = bot.inventory.items().find(item => item.name.includes('wool'));
    let bed = bot.inventory.items().find(item => item.name.includes('bed'));
    
    if (!bed && wool && wool.count >= 3 && planks.count >= 3 && bot.isValid) {
        try {
            const table = await bot.openCraftingTable(craftingTable);
            const bedRecipe = bot.recipesFor(mcData.itemsByName.red_bed?.id || mcData.itemsByName.white_bed?.id, null, 1, table)[0];
            if (bedRecipe) await bot.craft(bedRecipe, 1, table);
            table.close();
            await delay(500);
            bed = bot.inventory.items().find(item => item.name === 'bed' || item.name.includes('bed'));
        } catch (e) {}
    }

    if (bed && bot.isValid) {
        const bedPos = startPos.offset(0, 0, 1);
        await placeBlockAt(bot, bedPos, bed);
        humanChat(bot, 'Я спать, давайте скипнем ночь!');
        
        try {
            const bedBlock = bot.blockAt(bedPos);
            await bot.sleep(bedBlock);
            
            let sleepCheckCount = 0;
            const sleepInterval = setInterval(() => {
                const isNightNow = bot.time && (bot.time.timeOfDay > 13000 && bot.time.timeOfDay < 23000);
                if (!isNightNow || !bot.isSleeping || !bot.isValid) {
                    clearInterval(sleepInterval);
                    return;
                }
                sleepCheckCount++;
                if (sleepCheckCount === 1) humanChat(bot, 'Ребят, спать будете? Скипните ночь плз!');
                if (sleepCheckCount >= 2) {
                    clearInterval(sleepInterval);
                    humanChat(bot, 'Ай ладно, никто не спит... Пойду делом займусь.');
                    bot.wake().then(() => { if (bot.isValid) doNightHousework(bot); }).catch(() => {});
                }
            }, 4000);
        } catch (err) {
            if (bot.isValid) await doNightHousework(bot);
        }
    } else {
        if (bot.isValid) await doNightHousework(bot);
    }
    return true;
}

// --- НОЧНЫЕ ДЕЛА ---
async function doNightHousework(bot) {
    if (!bot.isValid) return;
    try {
        const chestBlock = bot.findBlock({ matching: mcData.blocksByName.chest.id, maxDistance: 5 });
        if (chestBlock && bot.isValid) {
            const chest = await bot.openChest(chestBlock);
            const trash = bot.inventory.items().filter(item => 
                item.name.includes('dirt') || item.name.includes('cobblestone') || item.name.includes('gravel')
            );
            for (const item of trash) {
                if (!bot.isValid) break;
                try { await chest.deposit(item.type, null, item.count); await delay(300); } catch (e) {}
            }
            chest.close();
            humanChat(bot, 'Разложил мусор по сундукам, красота.');
        }

        if (!bot.isValid) return;

        const ironCount = bot.inventory.count(mcData.itemsByName.iron_ingot?.id, null);
        const shield = bot.inventory.items().find(item => item.name === 'shield');
        if (!shield && ironCount >= 1 && bot.isValid) {
            const planks = bot.inventory.items().find(item => item.name.includes('planks'));
            if (planks && planks.count >= 6) {
                const craftingTable = await getOrCreateCraftingTable(bot);
                if (craftingTable && bot.isValid) {
                    const table = await bot.openCraftingTable(craftingTable);
                    const shieldRecipe = bot.recipesFor(mcData.itemsByName.shield.id, null, 1, table)[0];
                    if (shieldRecipe) {
                        await bot.craft(shieldRecipe, 1, table);
                        await delay(500);
                        const newShield = bot.inventory.items().find(item => item.name === 'shield');
                        if (newShield && bot.isValid) await bot.equip(newShield, 'off-hand');
                    }
                    table.close();
                }
            }
        }
    } catch (err) {}
}

// --- ВРЕМЕННОЕ УКРЫТИЕ 3x3 ---
async function buildShelter(bot) {
    if (!bot.isValid) return false;
    humanChat(bot, 'У меня мало блоков, построю временную коробку из грязи.');
    bot.pathfinder.movements.canDig = true;

    let buildBlocks = bot.inventory.items().filter(item => item.name.includes('planks') || item.name.includes('cobblestone') || item.name.includes('dirt'));
    let totalBlocks = buildBlocks.reduce((sum, item) => sum + item.count, 0);

    if (totalBlocks < 20 && bot.isValid) {
        for (let i = 0; i < 15; i++) {
            if (!bot.isValid) return false;
            const dirt = bot.findBlock({ matching: [mcData.blocksByName.dirt.id, mcData.blocksByName.grass_block.id], maxDistance: 4 });
            if (dirt) { try { await bot.dig(dirt); } catch(e) {} }
        }
    }

    const startPos = bot.entity.position.floored();
    for (let x = -1; x <= 1; x++) {
        for (let z = -1; z <= 1; z++) {
            for (let y = 0; y <= 2; y++) {
                if (!bot.isValid) return false;
                if (x === 0 && z === 0 && y !== 2) continue;
                const blockToPlace = bot.inventory.items().find(item => item.name.includes('planks') || item.name.includes('cobblestone') || item.name.includes('dirt'));
                if (!blockToPlace) break;
                await placeBlockAt(bot, startPos.offset(x, y, z), blockToPlace);
            }
        }
    }
    humanChat(bot, 'Пережду опасность здесь.');
    return true;
}

// --- СТАРТ С НУЛЯ ---
async function startSurvivalFromScratch(bot) {
    if (!bot.isValid) return;
    humanChat(bot, 'Пойду добуду дерево, надо крафтить инструменты!');
    bot.pathfinder.movements.canDig = true;

    try {
        const logs = bot.inventory.items().filter(item => item.name.includes('log'));
        if (logs.length < 3 && bot.isValid) {
            const logBlock = bot.findBlock({ matching: block => block.name.includes('log') || block.name.includes('wood'), maxDistance: 32 });
            if (!logBlock) return;
            await bot.pathfinder.goto(new goals.GoalNear(logBlock.position.x, logBlock.position.y, logBlock.position.z, 2));
            if (bot.isValid) await bot.dig(logBlock);
        }

        if (!bot.isValid) return;

        const currentLogs = bot.inventory.items().find(item => item.name.includes('log'));
        if (currentLogs) {
            const planksRecipe = bot.recipesFor(mcData.itemsByName.oak_planks.id, null, 1, null)[0]; 
            if (planksRecipe) await bot.craft(planksRecipe, 1, null);
        }
        await delay(500);

        const planks = bot.inventory.items().find(item => item.name.includes('planks'));
        if (planks && planks.count >= 4 && bot.isValid) {
            const tableRecipe = bot.recipesFor(mcData.itemsByName.crafting_table.id, null, 1, null)[0];
            if (tableRecipe) await bot.craft(tableRecipe, 1, null);
            const sticksRecipe = bot.recipesFor(mcData.itemsByName.stick.id, null, 1, null)[0];
            if (sticksRecipe) await bot.craft(sticksRecipe, 1, null);
        }

        if (!bot.isValid) return;

        const woodenPick = bot.inventory.items().find(item => item.name === 'wooden_pickaxe');
        if (!woodenPick && bot.isValid) {
            const craftingTable = await getOrCreateCraftingTable(bot);
            if (craftingTable && bot.isValid) {
                const table = await bot.openCraftingTable(craftingTable);
                const pickRecipe = bot.recipesFor(mcData.itemsByName.wooden_pickaxe.id, null, 1, table)[0];
                if (pickRecipe) await bot.craft(pickRecipe, 1, table);
                table.close();
            }
        }

        if (!bot.isValid) return;

        const cobblestones = bot.inventory.items().filter(item => item.name === 'cobblestone');
        if (cobblestones.reduce((acc, item) => acc + item.count, 0) < 3 && bot.isValid) {
            const stoneBlock = bot.findBlock({ matching: mcData.blocksByName.stone.id, maxDistance: 32 });
            if (stoneBlock) {
                await bot.pathfinder.goto(new goals.GoalNear(stoneBlock.position.x, stoneBlock.position.y, stoneBlock.position.z, 2));
                const currentPick = bot.inventory.items().find(item => item.name === 'wooden_pickaxe');
                if (currentPick && bot.isValid) await bot.equip(currentPick, 'hand');
                if (bot.isValid) await bot.dig(stoneBlock);
            }
        }

        if (!bot.isValid) return;

        const stonePick = bot.inventory.items().find(item => item.name === 'stone_pickaxe');
        if (!stonePick && bot.isValid) {
            const craftingTable = await getOrCreateCraftingTable(bot);
            if (craftingTable && bot.isValid) {
                const table = await bot.openCraftingTable(craftingTable);
                const stonePickRecipe = bot.recipesFor(mcData.itemsByName.stone_pickaxe.id, null, 1, table)[0];
                if (stonePickRecipe) await bot.craft(stonePickRecipe, 1, table);
                table.close();
            }
        }
    } catch (err) {
    } finally {
        bot.pathfinder.movements.canDig = false;
    }
}

// --- ДОБЫЧА РУДЫ ---
async function startMining(bot) {
    if (!bot.isValid) return;
    const oreNames = ['iron_ore', 'deepslate_iron_ore', 'gold_ore', 'deepslate_gold_ore'];
    const oreIds = oreNames.map(name => mcData.blocksByName[name]?.id).filter(id => id !== undefined);

    const oreBlock = bot.findBlock({ matching: oreIds, maxDistance: 32 });
    if (!oreBlock) return;

    bot.pathfinder.movements.canDig = true; 
    try {
        await bot.pathfinder.goto(new goals.GoalNear(oreBlock.position.x, oreBlock.position.y, oreBlock.position.z, 1));
        const pickaxe = bot.inventory.items().find(item => item.name.includes('pickaxe'));
        if (pickaxe && bot.isValid) await bot.equip(pickaxe, 'hand');
        if (bot.isValid) await bot.dig(oreBlock);
    } catch (err) {
    } finally {
        bot.pathfinder.movements.canDig = false;
    }
}

// --- КРАФТ БРОНИ ---
async function craftArmorPiece(bot, itemName) {
    if (!bot.isValid) return false;
    const craftingTable = await getOrCreateCraftingTable(bot);
    if (!craftingTable) return false;

    try {
        const table = await bot.openCraftingTable(craftingTable);
        const recipe = bot.recipesFor(mcData.itemsByName[itemName].id, null, 1, table)[0];
        if (!recipe) { table.close(); return false; }
        await bot.craft(recipe, 1, table);
        table.close();
        return true;
    } catch (err) {
        return false;
    }
}

async function autoCraftAndEquipBestArmor(bot) {
    if (!bot.isValid) return;
    const materials = ['diamond', 'iron', 'golden'];
    const armorTypes = ['helmet', 'chestplate', 'leggings', 'boots'];
    const resources = {
        diamond: bot.inventory.count(mcData.itemsByName.diamond?.id, null),
        iron: bot.inventory.count(mcData.itemsByName.iron_ingot?.id, null),
        golden: bot.inventory.count(mcData.itemsByName.gold_ingot?.id, null)
    };
    const costs = { helmet: 5, chestplate: 8, leggings: 7, boots: 4 };

    for (const material of materials) {
        let availableResources = resources[material];
        if (availableResources >= 4) {
            for (const type of armorTypes) {
                if (!bot.isValid) return;
                const fullItemName = `${material}_${type}`;
                const currentlyEquipped = bot.inventory.slots[bot.getEquipmentDestSlot(type)];
                if (currentlyEquipped && currentlyEquipped.name.includes(material)) continue;

                let existingItem = bot.inventory.items().find(item => item.name === fullItemName);
                if (!existingItem && availableResources >= costs[type]) {
                    const success = await craftArmorPiece(bot, fullItemName);
                    if (success) {
                        availableResources -= costs[type];
                        existingItem = bot.inventory.items().find(item => item.name === fullItemName);
                    }
                }
                if (existingItem && bot.isValid) { try { await bot.equip(existingItem, type); } catch (err) {} }
            }
            break;
        }
    }
}

async function equipBestWeapon(bot) {
    if (!bot.isValid) return;
    const weapons = bot.inventory.items().filter(item => item.name.includes('sword') || item.name.includes('axe') || item.name.includes('spear'));
    if (weapons.length > 0) {
        weapons.sort((a, b) => getWeaponScore(b.name) - getWeaponScore(a.name));
        if (!bot.heldItem || bot.heldItem.name !== weapons[0].name) {
            try { await bot.equip(weapons[0], 'hand'); } catch (err) {}
        }
    }
}

// --- АВТОНОМНЫЙ МОЗГ ---
async function runAutonomousBrain(bot) {
    while (bot.isValid) { 
        await delay(3000);
        if (!bot.isValid) break;
        if (bot.botState === 'busy' || bot.pvp.target) continue;

        try {
            const hp = bot.health;
            const isNight = bot.time && (bot.time.timeOfDay > 13000 && bot.time.timeOfDay < 23000);
            const commander = bot.nearestEntity(e => e.type === 'player' && !botNames.includes(e.username));

            if (hp < 10) {
                bot.botState = 'busy';
                humanChat(bot, 'У меня хп на донышке, я ливаю отсюда!');
                bot.pvp.stop();
                if (commander && bot.isValid) await bot.pathfinder.goto(new GoalFollow(commander, 3));
                await delay(5000);
                continue;
            }

            if (isNight && bot.botState !== 'in_shelter') {
                bot.botState = 'busy';
                bot.pathfinder.setGoal(null);
                const totalWood = bot.inventory.items().filter(item => item.name.includes('log') || item.name.includes('planks')).reduce((sum, i) => sum + i.count, 0);
                const built = totalWood >= 25 ? await buildRealHouse(bot) : await buildShelter(bot);
                bot.botState = built ? 'in_shelter' : 'idle';
                continue;
            }

            if (!isNight && bot.botState === 'in_shelter') {
                humanChat(bot, 'Утро наступило! Погнали дальше выживать.');
                bot.botState = 'busy';
                const frontBlock = bot.blockAt(bot.entity.position.offset(1, 1, 0));
                if (frontBlock && frontBlock.name !== 'air') {
                    bot.pathfinder.movements.canDig = true;
                    await bot.dig(frontBlock);
                    bot.pathfinder.movements.canDig = false;
                }
                bot.botState = 'idle';
                continue;
            }

            if (bot.botState === 'in_shelter') continue;

            const hostileMob = bot.nearestEntity(entity => {
                if (entity.type !== 'mob') return false;
                return ['zombie', 'skeleton', 'creeper', 'spider', 'witch'].includes(entity.name) && bot.entity.position.distanceTo(entity.position) < 12;
            });

            if (hostileMob) {
                bot.botState = 'busy';
                humanChat(bot, `Опа, ${hostileMob.name} приперся, ща раскидаю!`);
                await equipBestArmor(bot);
                await equipBestWeapon(bot);
                bot.pathfinder.setGoal(null);
                bot.pvp.attack(hostileMob);
                while (bot.pvp.target && bot.isValid) { await delay(1000); }
                bot.botState = 'idle';
                continue;
            }

            const materials = ['diamond', 'iron_ingot', 'gold_ingot'];
            if (materials.some(mat => bot.inventory.count(mcData.itemsByName[mat]?.id, null) >= 4)) {
                bot.botState = 'busy';
                await autoCraftAndEquipBestArmor(bot);
                bot.botState = 'idle';
                continue;
            }

            const hasPickaxe = bot.inventory.items().some(item => item.name.includes('pickaxe'));
            const hasFullArmor = bot.inventory.items().filter(item => item.name.includes('helmet') || item.name.includes('chestplate')).length >= 2;

            if (!hasPickaxe || !hasFullArmor) {
                bot.botState = 'busy';
                if (!hasPickaxe) await startSurvivalFromScratch(bot);
                else await startMining(bot);
                bot.botState = 'idle';
                continue;
            }

            if (commander && bot.isValid) {
                if (bot.entity.position.distanceTo(commander.position) > 6) {
                    bot.pathfinder.setGoal(new GoalFollow(commander, 4), true);
                }
            }
        } catch (e) {
            console.error(`Ошибка ИИ бота ${bot.username}:`, e);
        } finally {
            if (bot.isValid && bot.botState !== 'in_shelter') bot.botState = 'idle';
        }
    }
}

// --- СОЗДАНИЕ БОТА ---
function createBot(data) {
    const bot = mineflayer.createBot({
        host: 'localhost',
        port: data.port,
        username: data.username,
        version: MC_VERSION,
        auth: 'offline'
    });

    let isReconnecting = false;
    let askedForDay = false; 
    let lastHealth = 20;     
    const greetedPlayers = new Map(); 

    bot.botState = 'idle'; 
    bot.isValid = true;

    bot.loadPlugin(pathfinder);
    bot.loadPlugin(pvp);
    bot.loadPlugin(autoeat);
    
    if (data.username === 'Alpha_Defender') {
        radar(bot, { port: 3000 }); 
        console.log('[РАДАР] Веб-карта доступна по адресу http://localhost:3000');
    }

    bot.once('spawn', () => {
        setTimeout(() => {
            if (!bot.isValid) return;
            const joinGreetings = ['ку', 'ку всем', 'прив', 'всем привет', 'ку народ', 'здарова всем'];
            if (bot.health > 0) bot.chat(joinGreetings[Math.floor(Math.random() * joinGreetings.length)]);
        }, 3000 + Math.random() * 2000);
    });

    bot.once('spawn', () => {
        if (!bot.isValid) return;
        console.log(`[СИСТЕМА] Бот ${bot.username} запущен!`);
        const movements = new Movements(bot, mcData);
        movements.canDig = false; 
        bot.pathfinder.setMovements(movements);

        bot.autoEat.options.priority = 'foodPoints';
        bot.autoEat.options.bannedFood = ['rotten_flesh', 'spider_eye', 'pufferfish']; 
        bot.autoEat.options.eatingTimeout = 3000; 

        runAutonomousBrain(bot);
    });

    const lookInterval = setInterval(() => {
        if (!bot.isValid) { clearInterval(lookInterval); return; }
        if (bot.botState === 'idle' && !bot.pvp.target) {
            const randomLook = Math.random();
            if (randomLook < 0.3) {
                bot.look((Math.random() * 360 - 180) * (Math.PI / 180), (Math.random() * 40 - 20) * (Math.PI / 180), false);
            } else if (randomLook < 0.5) {
                const entity = bot.nearestEntity(e => e.type === 'player' || e.type === 'mob');
                if (entity) bot.lookAt(entity.position.offset(0, 1.6, 0));
            }
        }
    }, 4000);

    bot.on('move', () => {
        if (!bot.isValid) return;
        if (bot.pathfinder.isMoving() && !bot.pvp.target && Math.random() < 0.01 && bot.entity.onGround) {
            bot.setControlState('jump', true);
            setTimeout(() => { if (bot.isValid) bot.setControlState('jump', false); }, 150);
        }
    });

    const sneakInterval = setInterval(() => {
        if (!bot.isValid) { clearInterval(sneakInterval); return; }
        if (bot.botState === 'idle' && !bot.pvp.target) {
            const playerEntity = bot.nearestEntity(e => e.type === 'player' && !botNames.includes(e.username));
            if (playerEntity && bot.entity.position.distanceTo(playerEntity.position) < 5) {
                const username = playerEntity.username;
                const now = Date.now();

                if (!greetedPlayers.has(username) || now - greetedPlayers.get(username) > 180000) {
                    greetedPlayers.set(username, now);
                    bot.lookAt(playerEntity.position.offset(0, 1.6, 0));

                    if (Math.random() < 0.5) {
                        bot.botState = 'busy'; 
                        let crouches = 0;
                        const crouchInterval = setInterval(() => {
                            if (!bot.isValid) { clearInterval(crouchInterval); return; }
                            bot.setControlState('sneak', crouches % 2 === 0);
                            crouches++;
                            if (crouches > 4) {
                                clearInterval(crouchInterval);
                                bot.clearControlStates(); 
                                setTimeout(() => {
                                    if (!bot.isValid) return;
                                    bot.botState = 'idle';
                                    const stickyPhrases = [
                                        'СУКА ЗАЛИПАНИЕ КЛАВИШЬ ВЫЛЕТЕЛО',
                                        'блядское залипание опять окно вылезло хд',
                                        'ебаное залипание клавиш пацаны погодите',
                                        'АДМИН СУКА ШИФТ ЗАЛИП ДУРАЦКАЯ ВИНДА'
                                    ];
                                    humanChat(bot, stickyPhrases[Math.floor(Math.random() * stickyPhrases.length)]);
                                }, 3000); 
                            }
                        }, 120);
                    } else {
                        let crouches = 0;
                        const crouchInterval = setInterval(() => {
                            if (!bot.isValid) { clearInterval(crouchInterval); return; }
                            bot.setControlState('sneak', crouches % 2 === 0);
                            crouches++;
                            if (crouches > 5) { clearInterval(crouchInterval); bot.setControlState('sneak', false); }
                        }, 150);
                        humanChat(bot, ['ку', 'прив', 'привет', 'о, здорово'][Math.floor(Math.random() * 4)]);
                    }
                }
            }
        }
    }, 2000);

    bot.on('messagestr', (message, messagePosition) => {
        if (!bot.isValid) return;
        if (messagePosition === 'system' || messagePosition === 'chat') {
            const msg = message.toLowerCase();
            const deathKeywords = ['was slain', 'was shot', 'blew up', 'убит', 'утонул', 'погиб'];
            if (deathKeywords.some(kw => msg.includes(kw)) && !msg.includes(bot.username.toLowerCase())) {
                humanChat(bot, ['F', 'f', 'rip', 'ахах бывает', 'лол'][Math.floor(Math.random() * 5)]);
            }
        }
    });

    bot.on('health', () => {
        if (!bot.isValid) return;
        const currentHealth = bot.health; 
        if (currentHealth < lastHealth && currentHealth > 0) {
            const isNight = bot.time && bot.time.timeOfDay > 13000 && bot.time.timeOfDay < 23000;
            const skeleton = bot.nearestEntity(e => e.name === 'skeleton' && bot.entity.position.distanceTo(e.position) < 16);
            
            if (skeleton && Math.random() < 0.5) {
                bot.setControlState(Math.random() < 0.5 ? 'left' : 'right', true);
                setTimeout(() => { if (bot.isValid) bot.clearControlStates(); }, 600);
                humanChat(bot, ['сука скелет заебал со своим луком', 'да как он попадает вообще?!', 'бесит этот читер с луком'][Math.floor(Math.random() * 3)]);
            }

            if (currentHealth < 6 && isNight && !askedForDay) {
                askedForDay = true; 
                bot.setControlState('jump', true);
                bot.setControlState('back', true);
                setTimeout(() => { if (bot.isValid) bot.clearControlStates(); }, 1200);
                humanChat(bot, ['ЬЛЯТЬ АДМ ВКЛЮЧДИ ДЕН ЩА ЗДОХНУ', 'АДМИН ДЕНЬ ПЛЗЗЗ ЩА ВСЕ РЕСЫ ПРОСРУУУУ'][Math.floor(Math.random() * 2)]);
            }

            if (currentHealth >= 6 && Math.random() < 0.4) {
                bot.setControlState('back', true);
                if (Math.random() < 0.5) bot.setControlState('jump', true);
                setTimeout(() => { if (bot.isValid) bot.clearControlStates(); }, 500);
            }
        }
        if (currentHealth >= 18) askedForDay = false;
        lastHealth = currentHealth;
    });

    bot.on('spawn', () => {
        if (!bot.isValid) return;
        askedForDay = false;
        lastHealth = bot.health || 20; 
    });

    const reconnect = (reason) => {
        if (isReconnecting) return;
        isReconnecting = true;
        bot.isValid = false;
        
        clearInterval(lookInterval);
        clearInterval(sneakInterval);
        
        console.log(`[ВНИМАНИЕ] Бот ${data.username} отключился (${reason}). Переподключение...`);
        try { bot.quit(); } catch (e) {}
        bot.removeAllListeners(); 
        
        setTimeout(() => createBot(data), 5000);
    };

    bot.on('end', reconnect);
    bot.on('error', (err) => reconnect(err.message));
}

botsData.forEach(botInfo => createBot(botInfo));
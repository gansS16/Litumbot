const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');
const { createClient } = require('webdav');

// Токен бота
const token = '7789787229:AAFHYjf80IvSPus0gX2vzFlB_W7sJJXMcCo';
// ID администратора
const ADMIN_ID = 1787504954;
// Номер администратора
const ADMIN_PHONE = '89818449770';

// Настройки Nextcloud
const nextcloudConfig = {
    serverUrl: 'https://nextcloud.litum.org',
    webdavPath: '/remote.php/dav/files/C1F900DB-8CEF-4F0A-98D6-6191EFE4B2BC/Инструкции/',
    username: 'bottest',
    password: '!LitumLitum16!@$',
    directLink: 'https://nextcloud.litum.org/f/27375',
    autoRefreshInterval: 5 * 60 * 1000
};

// Создаем клиент WebDAV
const nextcloudClient = createClient(
    nextcloudConfig.serverUrl,
    {
        username: nextcloudConfig.username,
        password: nextcloudConfig.password
    }
);

// Создаем бота
const bot = new TelegramBot(token, { polling: true });

// Состояния пользователей
const userStates = {};
const authorizationQueue = {};
const aiContext = {};
const authFile = path.join(__dirname, 'authorized_phones.json');
const usersFile = path.join(__dirname, 'users_data.json');
const registrationFile = path.join(__dirname, 'user_registrations.json');
const blockedUsersFile = path.join(__dirname, 'blocked_users.json');

// Кэш Nextcloud
const nextcloudCache = {
    rootFolder: null,
    lastUpdated: null,
    refreshInterval: null,
    callbackCache: new Map(),
    callbackCounter: 0
};

// Загрузка данных
function loadAuthorizedPhones() {
    try {
        if (fs.existsSync(authFile)) {
            const data = fs.readFileSync(authFile, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.log('❌ Ошибка загрузки номеров:', error.message);
    }
    return [ADMIN_PHONE, '+79818449770', '79818449770'];
}

function loadUsersData() {
    try {
        if (fs.existsSync(usersFile)) {
            const data = fs.readFileSync(usersFile, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.log('❌ Ошибка загрузки данных пользователей:', error.message);
    }
    return {};
}

function loadUserRegistrations() {
    try {
        if (fs.existsSync(registrationFile)) {
            const data = fs.readFileSync(registrationFile, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.log('❌ Ошибка загрузки регистраций:', error.message);
    }
    return {};
}

function loadBlockedUsers() {
    try {
        if (fs.existsSync(blockedUsersFile)) {
            const data = fs.readFileSync(blockedUsersFile, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.log('❌ Ошибка загрузки блокировок:', error.message);
    }
    return {};
}

function saveAuthorizedPhones(phones) {
    try {
        fs.writeFileSync(authFile, JSON.stringify(phones, null, 2));
    } catch (error) {
        console.log('❌ Ошибка сохранения номеров:', error.message);
    }
}

function saveUsersData(users) {
    try {
        fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
    } catch (error) {
        console.log('❌ Ошибка сохранения данных пользователей:', error.message);
    }
}

function saveUserRegistrations(registrations) {
    try {
        fs.writeFileSync(registrationFile, JSON.stringify(registrations, null, 2));
    } catch (error) {
        console.log('❌ Ошибка сохранения регистраций:', error.message);
    }
}

function saveBlockedUsers(blockedUsers) {
    try {
        fs.writeFileSync(blockedUsersFile, JSON.stringify(blockedUsers, null, 2));
    } catch (error) {
        console.log('❌ Ошибка сохранения блокировок:', error.message);
    }
}

// Авторизованные номера
const authorizedPhones = loadAuthorizedPhones();
// Данные пользователей
const usersData = loadUsersData();
// Регистрации пользователей
const userRegistrations = loadUserRegistrations();
// Заблокированные пользователи
const blockedUsers = loadBlockedUsers();

// ========== NEXTCLOUD ФУНКЦИИ ==========
function generateShortId() {
    return (nextcloudCache.callbackCounter++).toString(36);
}

class FolderStructure {
    constructor(name, path, fullPath) {
        this.name = name;
        this.path = path;
        this.fullPath = fullPath;
        this.subfolders = [];
        this.files = [];
        this.parent = null;
        this.shortId = generateShortId();
    }

    addSubfolder(folder) {
        folder.parent = this;
        this.subfolders.push(folder);
    }

    addFile(file) {
        file.shortId = generateShortId();
        this.files.push(file);
    }

    getTotalFilesCount() {
        let count = this.files.length;
        for (const subfolder of this.subfolders) {
            count += subfolder.getTotalFilesCount();
        }
        return count;
    }

    getTotalFoldersCount() {
        let count = this.subfolders.length;
        for (const subfolder of this.subfolders) {
            count += subfolder.getTotalFoldersCount();
        }
        return count;
    }
}

async function buildNextcloudTree() {
    try {
        console.log('🌳 Строим структуру Nextcloud...');
        nextcloudCache.callbackCounter = 0;
        nextcloudCache.callbackCache.clear();
        const rootFolder = new FolderStructure('Инструкции', nextcloudConfig.webdavPath, nextcloudConfig.webdavPath);

        async function scanFolder(parentFolder, currentPath) {
            try {
                const items = await nextcloudClient.getDirectoryContents(currentPath);
                items.sort((a, b) => {
                    if (a.type === 'directory' && b.type !== 'directory') return -1;
                    if (a.type !== 'directory' && b.type === 'directory') return 1;
                    return a.basename.localeCompare(b.basename);
                });

                for (const item of items) {
                    if (item.type === 'directory') {
                        if (item.basename.startsWith('.')) {
                            continue;
                        }
                        const subfolder = new FolderStructure(
                            item.basename,
                            item.filename,
                            item.filename
                        );
                        parentFolder.addSubfolder(subfolder);
                        console.log(`📂 Добавлена папка: ${item.basename}`);
                        await scanFolder(subfolder, item.filename);
                    } else {
                        const fileExt = path.extname(item.basename).toLowerCase();
                        const fileName = path.basename(item.basename, fileExt);
                        const fileInfo = {
                            name: fileName,
                            fullName: item.basename,
                            fullPath: item.filename,
                            extension: fileExt,
                            size: item.size,
                            lastmod: item.lastmod,
                            type: 'file'
                        };
                        parentFolder.addFile(fileInfo);
                    }
                }
            } catch (error) {
                console.log(`⚠️ Нет доступа к папке ${currentPath}:`, error.message);
            }
        }

        await scanFolder(rootFolder, nextcloudConfig.webdavPath);
        console.log(`✅ Структура построена. Папок: ${rootFolder.getTotalFoldersCount()}, Файлов: ${rootFolder.getTotalFilesCount()}`);
        return rootFolder;
    } catch (error) {
        console.error('❌ Ошибка при построении структуры:', error.message);
        return new FolderStructure('Инструкции', nextcloudConfig.webdavPath, nextcloudConfig.webdavPath);
    }
}

function findFolderByShortId(rootFolder, shortId) {
    if (rootFolder.shortId === shortId) {
        return rootFolder;
    }
    for (const subfolder of rootFolder.subfolders) {
        const found = findFolderByShortId(subfolder, shortId);
        if (found) {
            return found;
        }
    }
    return null;
}

function findFileByShortId(rootFolder, shortId) {
    for (const file of rootFolder.files) {
        if (file.shortId === shortId) {
            return file;
        }
    }
    for (const subfolder of rootFolder.subfolders) {
        const found = findFileByShortId(subfolder, shortId);
        if (found) {
            return found;
        }
    }
    return null;
}

async function updateNextcloudCache() {
    try {
        console.log('🔄 Обновляем кэш Nextcloud...');
        const rootFolder = await buildNextcloudTree();
        nextcloudCache.rootFolder = rootFolder;
        nextcloudCache.lastUpdated = new Date();
        console.log(`✅ Кэш обновлен. Папок: ${rootFolder.getTotalFoldersCount()}, Файлов: ${rootFolder.getTotalFilesCount()}`);
    } catch (error) {
        console.error('❌ Ошибка обновления кэша:', error.message);
    }
}

function startAutoRefresh() {
    console.log(`🔄 Запускаем автообновление Nextcloud`);
    updateNextcloudCache();
    nextcloudCache.refreshInterval = setInterval(() => {
        updateNextcloudCache();
    }, nextcloudConfig.autoRefreshInterval);
}

async function showNextcloudRootMenu(chatId) {
    try {
        bot.sendChatAction(chatId, 'typing');
        if (!nextcloudCache.rootFolder) {
            await updateNextcloudCache();
        }
        const rootFolder = nextcloudCache.rootFolder;
        let message = `📚 ИНСТРУКЦИИ ИТ\n\n`;
        message += `📁 Папок: ${rootFolder.subfolders.length}\n`;
        message += `📄 Файлов: ${rootFolder.files.length}\n\n`;

        const keyboard = [];
        keyboard.push([
            { text: "🔄 Обновить", callback_data: "nc_refresh" },
            { text: "📊 Статистика", callback_data: "nc_stats" }
        ]);

        keyboard.push([{
            text: "🌐 Открыть в браузере",
            url: nextcloudConfig.directLink
        }]);

        // Отображение папок и файлов
        rootFolder.subfolders.forEach((folder) => {
            keyboard.push([{
                text: `📂 ${folder.name}`,
                callback_data: `nc_f_${folder.shortId}`
            }]);
        });

        rootFolder.files.forEach((file) => {
            const displayName = `${file.name}${file.extension}`;
            const displayText = displayName.length > 35 ?
                displayName.substring(0, 32) + '...' :
                displayName;
            keyboard.push([{
                text: `📄 ${displayText}`,
                callback_data: `nc_file_${file.shortId}`
            }]);
        });

        keyboard.push([
            { text: "🏠 Главная", callback_data: "home" },
            { text: "🤖 AI-помощник", callback_data: "ai_assistant" }
        ]);

        if (!userStates[chatId]) userStates[chatId] = {};
        userStates[chatId].currentNextcloudPath = rootFolder.fullPath;

        await bot.sendMessage(chatId, message, {
            reply_markup: { inline_keyboard: keyboard }
        });
    } catch (error) {
        console.error('❌ Ошибка Nextcloud:', error);
        await bot.sendMessage(chatId, "❌ Ошибка при загрузке Nextcloud");
    }
}

async function showNextcloudFolder(chatId, folderShortId) {
    try {
        bot.sendChatAction(chatId, 'typing');
        if (!nextcloudCache.rootFolder) {
            await updateNextcloudCache();
        }
        const folder = findFolderByShortId(nextcloudCache.rootFolder, folderShortId);
        if (!folder) {
            await bot.sendMessage(chatId, "❌ Папка не найдена");
            return;
        }
        let message = `📁 ${folder.name}\n\n`;
        const keyboard = [];
        if (folder.parent) {
            keyboard.push([{
                text: "⬅️ Назад",
                callback_data: `nc_f_${folder.parent.shortId}`
            }]);
        } else {
            keyboard.push([{
                text: "⬅️ В корень",
                callback_data: "nc_menu"
            }]);
        }

        // Упрощенное отображение папок
        folder.subfolders.forEach((subfolder) => {
            keyboard.push([{
                text: `📂 ${subfolder.name}`,
                callback_data: `nc_f_${subfolder.shortId}`
            }]);
        });

        if (folder.files.length > 0) {
            folder.files.forEach((file) => {
                const displayName = `${file.name}${file.extension}`;
                const displayText = displayName.length > 35 ?
                    displayName.substring(0, 32) + '...' :
                    displayName;
                keyboard.push([{
                    text: `📄 ${displayText}`,
                    callback_data: `nc_file_${file.shortId}`
                }]);
            });
        }

        keyboard.push([
            { text: "🏠 Главная", callback_data: "home" },
            { text: "🌐 Корень", callback_data: "nc_menu" }
        ]);

        await bot.sendMessage(chatId, message, {
            reply_markup: { inline_keyboard: keyboard }
        });
    } catch (error) {
        console.error('❌ Ошибка папки:', error);
        await bot.sendMessage(chatId, "❌ Ошибка при загрузке папки");
    }
}

async function downloadNextcloudFile(fileShortId, chatId) {
    try {
        if (!nextcloudCache.rootFolder) {
            await updateNextcloudCache();
        }
        const file = findFileByShortId(nextcloudCache.rootFolder, fileShortId);
        if (!file) {
            await bot.sendMessage(chatId, "❌ Файл не найден");
            return;
        }
        console.log(`📥 Скачиваем файл: ${file.fullName}`);

        const fileInfo = await nextcloudClient.stat(file.fullPath);
        if (!fileInfo) {
            throw new Error("Файл не найден на сервере");
        }

        const fileName = file.fullName;
        const tempFilePath = path.join(__dirname, 'temp', fileName);

        if (!fs.existsSync(path.join(__dirname, 'temp'))) {
            fs.mkdirSync(path.join(__dirname, 'temp'), { recursive: true });
        }

        const response = await nextcloudClient.getFileContents(file.fullPath, { format: 'binary' });
        fs.writeFileSync(tempFilePath, response, 'binary');

        const caption = `📄 ${fileName}`;
        await bot.sendDocument(chatId, tempFilePath, { caption: caption });

        fs.unlinkSync(tempFilePath);
        console.log(`✅ Файл отправлен: ${file.fullName}`);
    } catch (error) {
        console.error('❌ Ошибка скачивания файла:', error.message);
        await bot.sendMessage(chatId, `❌ Ошибка при скачивании файла: ${error.message}`);
    }
}

async function showNextcloudStats(chatId) {
    try {
        if (!nextcloudCache.rootFolder) {
            await updateNextcloudCache();
        }
        const rootFolder = nextcloudCache.rootFolder;
        let message = `📊 СТАТИСТИКА NEXTCLOUD\n\n`;
        message += `📁 Всего папок: ${rootFolder.getTotalFoldersCount()}\n`;
        message += `📄 Всего файлов: ${rootFolder.getTotalFilesCount()}\n`;
        message += `🕒 Обновлено: ${nextcloudCache.lastUpdated ? nextcloudCache.lastUpdated.toLocaleString('ru-RU') : 'никогда'}\n`;
        const keyboard = [
            [{ text: "🔄 Обновить", callback_data: "nc_refresh" }],
            [{ text: "📁 Открыть", callback_data: "nc_menu" }],
            [{ text: "🏠 Главная", callback_data: "home" }]
        ];
        await bot.sendMessage(chatId, message, {
            reply_markup: { inline_keyboard: keyboard }
        });
    } catch (error) {
        console.error('❌ Ошибка статистики:', error);
        await bot.sendMessage(chatId, "❌ Ошибка при получении статистики");
    }
}

async function handleNextcloudCallback(chatId, data, callbackQuery) {
    try {
        if (data === 'nc_menu') {
            await bot.answerCallbackQuery(callbackQuery.id, { text: "📚 Загружаем..." });
            await showNextcloudRootMenu(chatId);
            return;
        }
        if (data === 'nc_refresh') {
            await bot.answerCallbackQuery(callbackQuery.id, { text: "🔄 Обновляем..." });
            await updateNextcloudCache();
            await showNextcloudRootMenu(chatId);
            return;
        }
        if (data === 'nc_stats') {
            await bot.answerCallbackQuery(callbackQuery.id, { text: "📊 Статистика..." });
            await showNextcloudStats(chatId);
            return;
        }
        if (data.startsWith('nc_f_')) {
            const folderShortId = data.replace('nc_f_', '');
            await bot.answerCallbackQuery(callbackQuery.id, { text: "📂 Открываем..." });
            await showNextcloudFolder(chatId, folderShortId);
            return;
        }
        if (data.startsWith('nc_file_')) {
            const fileShortId = data.replace('nc_file_', '');
            await bot.answerCallbackQuery(callbackQuery.id, { text: "📥 Скачиваем файл..." });
            await downloadNextcloudFile(fileShortId, chatId);
            return;
        }
    } catch (error) {
        console.error('❌ Ошибка обработки Nextcloud:', error);
        await bot.answerCallbackQuery(callbackQuery.id, { text: "❌ Ошибка" });
    }
}

// ========== ОСНОВНЫЕ ФУНКЦИИ БОТА ==========
function isPhoneAuthorized(phone) {
    const normalized = phone.replace(/[^\d]/g, '');
    return authorizedPhones.includes(phone) ||
           authorizedPhones.includes(normalized) ||
           authorizedPhones.includes('+' + normalized);
}

function findUserIdByPhone(phone) {
    for (const [userId, userData] of Object.entries(usersData)) {
        if (userData.phone === phone) {
            return parseInt(userId);
        }
    }
    return null;
}

function isUserBlocked(userId) {
    return blockedUsers[userId] && blockedUsers[userId].isBlocked === true;
}

function blockUser(userId, reason = 'Удален администратором') {
    blockedUsers[userId] = {
        isBlocked: true,
        blockReason: reason,
        blockedAt: new Date().toISOString(),
        blockedBy: ADMIN_ID
    };
    saveBlockedUsers(blockedUsers);
    const userData = usersData[userId];
    if (userData && userData.phone) {
        const phoneIndex = authorizedPhones.indexOf(userData.phone);
        if (phoneIndex !== -1) {
            authorizedPhones.splice(phoneIndex, 1);
            saveAuthorizedPhones(authorizedPhones);
        }
    }
    delete usersData[userId];
    saveUsersData(usersData);
    delete aiContext[userId];
    console.log(`🚫 Пользователь ${userId} заблокирован`);
}

function unblockUser(userId) {
    if (blockedUsers[userId]) {
        delete blockedUsers[userId];
        saveBlockedUsers(blockedUsers);
        console.log(`✅ Пользователь ${userId} разблокирован`);
        return true;
    }
    return false;
}

function notifyUserAboutAccess(userId, phoneNumber) {
    bot.sendMessage(userId,
        `✅ ВАМ ПРЕДОСТАВЛЕН ДОСТУП!\n\n` +
        `Ваш номер: ${phoneNumber}\n` +
        `Теперь вы можете пользоваться ботом.\n\n` +
        `Отправьте /start для начала работы.`
    ).catch(err => {
        console.log(`❌ Не удалось уведомить пользователя ${userId}:`, err.message);
    });
}

function notifyAdminAboutRequest(userInfo, phoneNumber) {
    const message = `🆕 НОВЫЙ ЗАПРОС НА ДОСТУП\n\n` +
                   `👤 Пользователь: ${userInfo.first_name} ${userInfo.last_name || ''}\n` +
                   `📱 Телефон: ${phoneNumber}\n` +
                   `🆔 ID: ${userInfo.id}\n\n` +
                   `Для разрешения доступа отправьте:\n` +
                   `/allow ${userInfo.id}`;
    bot.sendMessage(ADMIN_ID, message);
}

function registerUserByID(userId, phoneNumber = null, username = null) {
    const timestamp = new Date().toLocaleString();
    userRegistrations[userId] = {
        user_id: userId,
        phone_number: phoneNumber || 'Неизвестен',
        username: username || 'Не указан',
        registration_time: timestamp,
        status: 'pending'
    };
    saveUserRegistrations(userRegistrations);
    const message = `📋 ЗАПРОС НА РЕГИСТРАЦИЮ\n\n` +
                   `👤 Пользователь: ${username || 'Не указан'}\n` +
                   `🆔 ID: ${userId}\n` +
                   `📱 Телефон: ${phoneNumber || 'Неизвестен'}\n\n` +
                   `Для добавления отправьте:\n` +
                   `/addphone_user ${phoneNumber || 'НОМЕР'} ${userId}`;
    bot.sendMessage(ADMIN_ID, message);
    console.log(`📋 Новый запрос: ID ${userId}`);
}

function requestPhoneNumber(chatId, message = "") {
    const keyboard = {
        reply_markup: {
            keyboard: [[
                {
                    text: "📱 ОТПРАВИТЬ НОМЕР ТЕЛЕФОНА",
                    request_contact: true
                }
            ]],
            resize_keyboard: true
        }
    };
    const defaultMessage = "🔐 Для доступа к инструкциям необходимо поделиться номером телефона.";
    bot.sendMessage(chatId, message || defaultMessage, keyboard);
}

function ensureAdminState(chatId) {
    if (chatId === ADMIN_ID) {
        if (!userStates[chatId] || !userStates[chatId].authenticated) {
            userStates[chatId] = {
                authenticated: true,
                isAdmin: true
            };
            console.log(`👑 Автоматически инициализирован state для администратора ${chatId}`);
        }
        return userStates[chatId];
    }
    return userStates[chatId];
}

function showMainMenu(chatId, additionalMessage = "") {
    ensureAdminState(chatId);
    const state = userStates[chatId];
    if (!state) return;

    let message = "🏠 ГЛАВНОЕ МЕНЮ\n\n";
    if (additionalMessage) {
        message = additionalMessage + "\n\n";
    }

    const inlineKeyboard = [];
    if (chatId === ADMIN_ID) {
        inlineKeyboard.push([{
            text: "👑 Панель администратора",
            callback_data: "admin_panel"
        }]);
    }

    inlineKeyboard.push([{
        text: "🍽️ Заполнить форму на питание",
        url: "https://forms.yandex.ru/cloud/66f55d83068ff045e854fe51"
    }]);

    inlineKeyboard.push([{
        text: "📱 Запрос на выдачу сим-карты",
        url: "https://glpi.litum.org/marketplace/formcreator/front/formdisplay.php?id=6"
    }]);

    inlineKeyboard.push([{
        text: "⚠️ Сообщение об опасности",
        url: "https://forms.yandex.ru/cloud/6703cec884227c8e1386110f/"
    }]);

    inlineKeyboard.push([{
        text: "🤖 AI-помощник",
        callback_data: "ai_assistant"
    }]);

    inlineKeyboard.push([{
        text: `📚 Инструкции ИТ`,
        callback_data: "nc_menu"
    }]);

    inlineKeyboard.push([
        { text: "🔍 Поиск", callback_data: "search" },
        { text: "🤖 AI", callback_data: "ai_quick" },
        { text: "📱 Номер", callback_data: "phone" }
    ]);

    userStates[chatId] = state;
    bot.sendMessage(chatId, message, {
        reply_markup: {
            inline_keyboard: inlineKeyboard
        }
    });
}

function showAdminPanel(chatId) {
    const pendingRegistrations = Object.values(userRegistrations).filter(r => r.status === 'pending').length;
    const message = `👑 ПАНЕЛЬ АДМИНИСТРАТОРА\n\n` +
                   `📊 Статистика:\n` +
                   `• Авторизованных номеров: ${authorizedPhones.length}\n` +
                   `• Запросов в очереди: ${Object.keys(authorizationQueue).length}\n` +
                   `• Пользователей в базе: ${Object.keys(usersData).length}\n` +
                   `• Запросов на регистрацию: ${pendingRegistrations}\n` +
                   `• Заблокированных: ${Object.keys(blockedUsers).length}\n` +
                   `• Nextcloud: ${nextcloudCache.rootFolder ? nextcloudCache.rootFolder.getTotalFoldersCount() + ' папок' : 'не загружено'}\n\n` +
                   `📋 Основные команды:\n` +
                   `/users - Список пользователей\n` +
                   `/requests - Запросы на доступ\n` +
                   `/blocked - Заблокированные\n` +
                   `/addphone +79123456789 - Добавить номер\n` +
                   `/block <ID> - Заблокировать пользователя\n` +
                   `/unblock <ID> - Разблокировать пользователя`;

    const inlineKeyboard = [
        [
            { text: "📋 Запросы на доступ", callback_data: "admin_requests" },
            { text: "👥 Пользователи", callback_data: "admin_users" }
        ],
        [
            { text: "🚫 Заблокированные", callback_data: "admin_blocked" },
            { text: "📝 Регистрации", callback_data: "admin_registrations" }
        ],
        [
            { text: "🌐 Nextcloud", callback_data: "nc_menu" },
            { text: "🤖 AI статистика", callback_data: "admin_ai_stats" }
        ],
        [
            { text: "📊 Обновить статистику", callback_data: "admin_refresh_stats" }
        ],
        [
            { text: "🏠 Главное меню", callback_data: "home" }
        ]
    ];

    bot.sendMessage(chatId, message, {
        reply_markup: { inline_keyboard: inlineKeyboard }
    });
}

function showAdminSection(chatId, section) {
    let message = "";
    switch (section) {
        case 'requests':
            const requests = Object.values(authorizationQueue);
            if (requests.length === 0) {
                message = "✅ Нет ожидающих запросов.";
            } else {
                message = `📋 ЗАПРОСЫ НА ДОСТУП: ${requests.length}\n\n`;
                requests.forEach((request, index) => {
                    message += `${index + 1}. ${request.userInfo.first_name} ${request.userInfo.last_name || ''}\n`;
                    message += `   📱 ${request.phoneNumber}\n`;
                    message += `   /allow ${request.userInfo.id}\n\n`;
                });
            }
            break;
        case 'users':
            message = `📱 АВТОРИЗОВАННЫЕ НОМЕРА: ${authorizedPhones.length}\n\n`;
            authorizedPhones.forEach((phone, index) => {
                const isAdmin = phone === ADMIN_PHONE;
                const userId = findUserIdByPhone(phone);
                message += `${index + 1}. ${phone} `;
                if (isAdmin) message += '👑';
                message += '\n';
            });
            break;
        case 'blocked':
            if (Object.keys(blockedUsers).length === 0) {
                message = '✅ Нет заблокированных пользователей.';
            } else {
                message = `🚫 ЗАБЛОКИРОВАННЫЕ: ${Object.keys(blockedUsers).length}\n\n`;
                Object.entries(blockedUsers).forEach(([userId, blockData], index) => {
                    message += `${index + 1}. ID: ${userId}\n`;
                    message += `   Причина: ${blockData.blockReason}\n`;
                    message += `   Заблокирован: ${new Date(blockData.blockedAt).toLocaleString('ru-RU')}\n\n`;
                });
            }
            break;
        case 'registrations':
            const pendingRegistrations = Object.values(userRegistrations).filter(r => r.status === 'pending');
            if (pendingRegistrations.length === 0) {
                message = '✅ Нет запросов на регистрацию.';
            } else {
                message = `📋 РЕГИСТРАЦИИ: ${pendingRegistrations.length}\n\n`;
                pendingRegistrations.forEach((reg, index) => {
                    message += `${index + 1}. ID: ${reg.user_id}\n`;
                    message += `   Телефон: ${reg.phone_number}\n`;
                    message += `   Зарегистрирован: ${reg.registration_time}\n\n`;
                });
            }
            break;
        case 'ai_stats':
            message = `🤖 СТАТИСТИКА AI\n\n` +
                     `• Активных контекстов: ${Object.keys(aiContext).length}\n` +
                     `• Пользователей в базе: ${Object.keys(usersData).length}\n` +
                     `• Nextcloud: ${nextcloudCache.rootFolder ? nextcloudCache.rootFolder.getTotalFilesCount() + ' файлов' : 'не загружено'}`;
            break;
    }

    const inlineKeyboard = [
        [{ text: "⬅️ Назад в панель", callback_data: "admin_panel" }],
        [{ text: "🏠 Главное меню", callback_data: "home" }]
    ];

    bot.sendMessage(chatId, message, {
        reply_markup: { inline_keyboard: inlineKeyboard }
    });
}

function handleAICallback(chatId, data, callbackQuery) {
    if (data.startsWith('admin_')) {
        if (chatId !== ADMIN_ID) {
            bot.answerCallbackQuery(callbackQuery.id, { text: "❌ Нет прав" });
            return;
        }
        switch (data) {
            case 'admin_panel':
                bot.answerCallbackQuery(callbackQuery.id, { text: "👑 Панель" });
                showAdminPanel(chatId);
                break;
            case 'admin_requests':
                bot.answerCallbackQuery(callbackQuery.id, { text: "📋 Запросы" });
                showAdminSection(chatId, 'requests');
                break;
            case 'admin_users':
                bot.answerCallbackQuery(callbackQuery.id, { text: "👥 Пользователи" });
                showAdminSection(chatId, 'users');
                break;
            case 'admin_blocked':
                bot.answerCallbackQuery(callbackQuery.id, { text: "🚫 Заблокированные" });
                showAdminSection(chatId, 'blocked');
                break;
            case 'admin_registrations':
                bot.answerCallbackQuery(callbackQuery.id, { text: "📝 Регистрации" });
                showAdminSection(chatId, 'registrations');
                break;
            case 'admin_ai_stats':
                bot.answerCallbackQuery(callbackQuery.id, { text: "🤖 Статистика" });
                showAdminSection(chatId, 'ai_stats');
                break;
            case 'admin_refresh_stats':
                bot.answerCallbackQuery(callbackQuery.id, { text: "🔄 Обновляем статистику..." });
                showAdminPanel(chatId);
                break;
        }
        return;
    }
    switch (data) {
        case 'ai_assistant':
            bot.answerCallbackQuery(callbackQuery.id, { text: "🤖 Помощник" });
            bot.sendMessage(chatId,
                "🤖 AI-ПОМОЩНИК\n\n" +
                "Задайте вопрос обычными словами:\n\n" +
                "Примеры:\n" +
                "• Как настроить принтер?\n" +
                "• Где найти инструкцию?\n" +
                "• Проблема с тонером"
            );
            if (userStates[chatId]) userStates[chatId].aiMode = true;
            break;
        case 'ai_quick':
            bot.answerCallbackQuery(callbackQuery.id, { text: "🤖 Вопрос" });
            bot.sendMessage(chatId, "Задайте ваш вопрос:");
            if (userStates[chatId]) userStates[chatId].aiMode = true;
            break;
    }
}

function handleHomeButton(chatId, callbackQuery) {
    bot.answerCallbackQuery(callbackQuery.id, { text: "🏠 Главная" });
    userStates[chatId] = {
        authenticated: true,
        isAdmin: chatId === ADMIN_ID
    };
    showMainMenu(chatId);
}

async function searchInstructionsByAI(chatId, query) {
    try {
        if (!nextcloudCache.rootFolder) {
            await updateNextcloudCache();
        }

        const queryLower = query.toLowerCase();
        const results = [];

        function searchInFolder(folder) {
            folder.files.forEach(file => {
                if (file.name.toLowerCase().includes(queryLower) ||
                    file.fullName.toLowerCase().includes(queryLower)) {
                    results.push(file);
                }
            });

            folder.subfolders.forEach(subfolder => {
                if (subfolder.name.toLowerCase().includes(queryLower)) {
                    results.push(subfolder);
                }
                searchInFolder(subfolder);
            });
        }

        searchInFolder(nextcloudCache.rootFolder);

        if (results.length === 0) {
            await bot.sendMessage(chatId, "❌ Ничего не найдено по вашему запросу.");
            return;
        }

        const keyboard = [];
        results.slice(0, 10).forEach((item, index) => {
            if (item.type === 'file') {
                keyboard.push([{
                    text: `📄 ${item.name}${item.extension}`,
                    callback_data: `nc_file_${item.shortId}`
                }]);
            } else {
                keyboard.push([{
                    text: `📂 ${item.name}`,
                    callback_data: `nc_f_${item.shortId}`
                }]);
            }
        });

        await bot.sendMessage(chatId, `🤖 Найдено ${results.length} результатов по запросу "${query}":`, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        });
    } catch (error) {
        console.error('❌ Ошибка поиска:', error);
        await bot.sendMessage(chatId, "❌ Ошибка при поиске инструкций.");
    }
}

// ========== ОБРАБОТЧИКИ СОБЫТИЙ ==========
bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    const userName = msg.from.first_name || 'Пользователь';
    const userInfo = msg.from;
    console.log(`👤 /start от ${userName} (${chatId})`);

    if (isUserBlocked(chatId)) {
        bot.sendMessage(chatId,
            `🚫 ДОСТУП ЗАБЛОКИРОВАН\n\n` +
            `Вы были заблокированы в системе.\n` +
            `Для восстановления доступа обратитесь к администратору.`
        );
        return;
    }

    if (!usersData[chatId]) {
        usersData[chatId] = {
            phone: '',
            firstName: userInfo.first_name,
            lastName: userInfo.last_name || '',
            username: userInfo.username || '',
            firstSeen: new Date().toISOString()
        };
        saveUsersData(usersData);
        if (chatId !== ADMIN_ID) {
            registerUserByID(chatId, 'Неизвестен', userName);
        }
    }

    if (chatId === ADMIN_ID) {
        console.log(`👑 Администратор ${userName} авторизован`);
        userStates[chatId] = {
            authenticated: true,
            isAdmin: true
        };
        bot.sendMessage(chatId,
            `👑 ДОБРО ПОЖАЛОВАТЬ, АДМИНИСТРАТОР!\n\n` +
            `Используйте /admin для управления или начните просмотр инструкций:`
        );
        setTimeout(() => showMainMenu(chatId), 1000);
        return;
    }

    userStates[chatId] = {
        authenticated: false,
        isAdmin: false
    };

    const welcomeMessage = `👋 Привет, ${userName}!\n\n` +
                          `🤖 Это умный бот с AI-помощником\n\n` +
                          `После авторизации вы сможете:\n` +
                          `• 📁 Получить доступ к инструкциям\n` +
                          `• 🤖 Задавать вопросы AI-помощнику\n` +
                          `• 🌐 Использовать Nextcloud\n` +
                          `• 🔍 Искать файлы`;

    bot.sendMessage(chatId, welcomeMessage);
    requestPhoneNumber(chatId);
});

bot.on('callback_query', async (callbackQuery) => {
    const chatId = callbackQuery.message.chat.id;
    const data = callbackQuery.data;
    console.log(`🖱 Нажата кнопка: ${data} от пользователя ${chatId}`);

    if (isUserBlocked(chatId)) {
        await bot.answerCallbackQuery(callbackQuery.id, { text: "🚫 Вы заблокированы" });
        return;
    }

    const state = ensureAdminState(chatId);
    if (!state || !state.authenticated) {
        await bot.answerCallbackQuery(callbackQuery.id, { text: "❌ Необходима авторизация" });
        return;
    }

    try {
        if (data === 'home') {
            await handleHomeButton(chatId, callbackQuery);
            return;
        }

        if (data.startsWith('nc_')) {
            await handleNextcloudCallback(chatId, data, callbackQuery);
            return;
        }

        if (data.startsWith('admin_') || data.startsWith('ai_')) {
            await handleAICallback(chatId, data, callbackQuery);
            return;
        }

        switch (data) {
            case 'search':
                state.searchMode = true;
                state.searchResults = null;
                await bot.answerCallbackQuery(callbackQuery.id, { text: "🔍 Поиск" });
                await bot.sendMessage(chatId, "🔍 Введите название для поиска:");
                break;
            case 'phone':
                await bot.answerCallbackQuery(callbackQuery.id, { text: "📱 Номер" });
                await requestPhoneNumber(chatId);
                break;
            default:
                await bot.answerCallbackQuery(callbackQuery.id, { text: "❌ Неизвестно" });
        }
    } catch (error) {
        console.error('❌ Ошибка обработки callback:', error);
        await bot.answerCallbackQuery(callbackQuery.id, { text: "❌ Ошибка" });
    }
});

bot.on('message', (msg) => {
    const chatId = msg.chat.id;
    const userMessage = msg.text ? msg.text.trim() : '';

    if (msg.from.is_bot) return;

    if (chatId !== ADMIN_ID && isUserBlocked(chatId)) {
        bot.sendMessage(chatId, `🚫 ДОСТУП ЗАБЛОКИРОВАН`);
        return;
    }

    const state = userStates[chatId];
    if (state && state.aiMode) {
        searchInstructionsByAI(chatId, userMessage);
        return;
    }

    if (chatId === ADMIN_ID && !userStates[chatId]) {
        userStates[chatId] = {
            authenticated: true,
            isAdmin: true
        };
    }

    if (!userStates[chatId]) {
        userStates[chatId] = {
            authenticated: false,
            isAdmin: false
        };
    }

    const currentState = userStates[chatId];

    if (msg.contact) {
        const phoneNumber = msg.contact.phone_number;
        console.log(`📱 Авторизация: ${phoneNumber}`);

        if (usersData[chatId]) {
            usersData[chatId].phone = phoneNumber;
            saveUsersData(usersData);
        }

        if (isPhoneAuthorized(phoneNumber)) {
            currentState.authenticated = true;
            bot.sendMessage(chatId,
                `✅ Авторизация успешна!\n\n` +
                `Теперь вы можете пользоваться ботом.`,
                { reply_markup: { remove_keyboard: true } }
            );
            setTimeout(() => showMainMenu(chatId), 1000);
        } else {
            const request = {
                userInfo: msg.from,
                phoneNumber: phoneNumber,
                timestamp: new Date(),
                chatId: chatId
            };
            authorizationQueue[chatId] = request;
            notifyAdminAboutRequest(msg.from, phoneNumber);
            bot.sendMessage(chatId,
                `⏳ ЗАПРОС ОТПРАВЛЕН АДМИНИСТРАТОРУ\n\n` +
                `Ожидайте подтверждения доступа.`
            );
        }
        return;
    }

    if (chatId !== ADMIN_ID && !currentState.authenticated) {
        requestPhoneNumber(chatId, "❌ Необходима авторизация.");
        return;
    }

    showMainMenu(chatId, "❌ Команда не распознана");
});

bot.onText(/\/admin/, (msg) => {
    const chatId = msg.chat.id;
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    showAdminPanel(chatId);
});

bot.onText(/\/users/, (msg) => {
    const chatId = msg.chat.id;
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    showAdminSection(chatId, 'users');
});

bot.onText(/\/requests/, (msg) => {
    const chatId = msg.chat.id;
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    showAdminSection(chatId, 'requests');
});

bot.onText(/\/blocked/, (msg) => {
    const chatId = msg.chat.id;
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    showAdminSection(chatId, 'blocked');
});

bot.onText(/\/block (\d+)/, (msg, match) => {
    const chatId = msg.chat.id;
    const userId = parseInt(match[1]);
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    if (isUserBlocked(userId)) {
        bot.sendMessage(chatId, `❌ Пользователь ${userId} уже заблокирован.`);
        return;
    }
    blockUser(userId, 'Заблокирован администратором');
    bot.sendMessage(chatId, `✅ Пользователь ${userId} заблокирован.`);
});

bot.onText(/\/unblock (\d+)/, (msg, match) => {
    const chatId = msg.chat.id;
    const userId = parseInt(match[1]);
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    if (unblockUser(userId)) {
        bot.sendMessage(chatId, `✅ Пользователь ${userId} разблокирован.`);
    } else {
        bot.sendMessage(chatId, `❌ Пользователь ${userId} не найден в списке заблокированных.`);
    }
});

bot.onText(/\/allow (\d+)/, (msg, match) => {
    const chatId = msg.chat.id;
    const userId = parseInt(match[1]);
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    const request = authorizationQueue[userId];
    if (!request) {
        bot.sendMessage(chatId, '❌ Запрос не найден.');
        return;
    }
    const phoneNumber = request.phoneNumber;
    if (!authorizedPhones.includes(phoneNumber)) {
        authorizedPhones.push(phoneNumber);
        saveAuthorizedPhones(authorizedPhones);
    }
    usersData[userId] = {
        phone: phoneNumber,
        firstName: request.userInfo.first_name,
        lastName: request.userInfo.last_name || '',
        username: request.userInfo.username || '',
        accessGranted: new Date().toISOString()
    };
    saveUsersData(usersData);
    delete authorizationQueue[userId];
    bot.sendMessage(chatId, `✅ Доступ разрешен для ${phoneNumber}`);
    notifyUserAboutAccess(userId, phoneNumber);
});

bot.onText(/\/addphone (.+)/, (msg, match) => {
    const chatId = msg.chat.id;
    const phoneNumber = match[1];
    if (chatId !== ADMIN_ID) {
        bot.sendMessage(chatId, '❌ У вас нет прав администратора.');
        return;
    }
    const cleanPhone = phoneNumber.replace(/[^\d+]/g, '');
    if (!cleanPhone.match(/^[\d+]{10,15}$/)) {
        bot.sendMessage(chatId, '❌ Неверный формат номера.');
        return;
    }
    if (!authorizedPhones.includes(cleanPhone)) {
        authorizedPhones.push(cleanPhone);
        saveAuthorizedPhones(authorizedPhones);
        bot.sendMessage(chatId, `✅ Номер ${cleanPhone} добавлен.`);
    } else {
        bot.sendMessage(chatId, `✅ Номер ${cleanPhone} уже есть.`);
    }
});

bot.on('error', (error) => {
    console.log('⚠️ Ошибка бота:', error.message);
});

bot.on('polling_error', (error) => {
    console.log('⚠️ Ошибка polling:', error.message);
});

console.log('✅ Бот запущен!');
console.log('👑 Администратор ID:', ADMIN_ID);
console.log('📱 Авторизованных номеров:', authorizedPhones.length);
console.log('👥 Пользователей в базе:', Object.keys(usersData).length);
console.log('🤖 AI-функционал: АКТИВЕН');
console.log('🌐 Nextcloud: АКТИВЕН');
console.log('🔄 Автообновление: АКТИВНО');

// Запускаем автообновление Nextcloud
startAutoRefresh();

// Обработка завершения
process.on('SIGINT', () => {
    console.log('🛑 Останавливаем бота...');
    if (nextcloudCache.refreshInterval) {
        clearInterval(nextcloudCache.refreshInterval);
    }
    process.exit();
});

console.log('⏳ Ожидание сообщений...');

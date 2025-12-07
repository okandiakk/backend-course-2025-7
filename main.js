require('dotenv').config();
const { Pool } = require('pg');
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { program } = require('commander');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

// Налаштування підключення до БД
const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

// Перевірка підключення
pool.connect((err, client, release) => {
  if (err) {
    console.error('Помилка підключення до БД:', err.stack);
  } else {
    console.log('Успішно підключено до БД');
    release();
  }
});

program
  .option('-h, --host <host>', 'server host', process.env.HOST || '0.0.0.0')
  .option('-p, --port <port>', 'server port', process.env.PORT || '3000')
  .option('-c, --cache <path>', 'cache directory path', process.env.CACHE_PATH || './cache');
program.parse(process.argv);
const options = program.opts();

// Створюємо директорію для кешу, якщо не існує
if (!fs.existsSync(options.cache)) {
    fs.mkdirSync(options.cache, { recursive: true });
}

const app = express();
const inventoryFile = path.join(options.cache, 'inventory.json');

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Налаштування Multer для завантаження файлів
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, options.cache);
    },
    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${file.originalname}`;
        cb(null, uniqueName);
    }
});
const upload = multer({ storage: storage });

// Отримуємо правильний хост для відображення
const getDisplayHost = (host) => {
  if (host === '0.0.0.0') return 'localhost';
  return host;
};

// Swagger конфігурація
const swaggerOptions = {
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'Inventory Service API',
            version: '1.0.0',
            description: 'API для управління інвентаризацією'
        },
        servers: [
            {
                url: `http://${getDisplayHost(options.host)}:${options.port}`,
                description: 'Development server'
            }
        ]
    },
    apis: ['./main.js']
};

const swaggerDocs = swaggerJsdoc(swaggerOptions);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));

// Функції для роботи з даними
function readInventory() {
    if (!fs.existsSync(inventoryFile)) {
        return [];
    }
    const data = fs.readFileSync(inventoryFile, 'utf8');
    return JSON.parse(data);
}

function saveInventory(inventory) {
    fs.writeFileSync(inventoryFile, JSON.stringify(inventory, null, 2));
}

/**
 * @swagger
 * /RegisterForm.html:
 *   get:
 *     summary: Веб форма для реєстрації пристрою
 *     responses:
 *       200:
 *         description: HTML форма
 */
app.get('/RegisterForm.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'RegisterForm.html'));
});

/**
 * @swagger
 * /SearchForm.html:
 *   get:
 *     summary: Веб форма для пошуку пристрою
 *     responses:
 *       200:
 *         description: HTML форма
 */
app.get('/SearchForm.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'SearchForm.html'));
});

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нового пристрою
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *                 description: Назва речі (обов'язково)
 *               description:
 *                 type: string
 *                 description: Опис речі
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: Фото речі
 *     responses:
 *       201:
 *         description: Пристрій успішно зареєстрований
 *       400:
 *         description: Не вказано обов'язкове поле
 */
app.post('/register', upload.single('photo'), (req, res) => {
    const { inventory_name, description } = req.body;

    if (!inventory_name) {
        return res.status(400).send('Ім\'я речі є обов\'язковим полем');
    }

    const inventory = readInventory();
    const newId = inventory.length > 0 ? Math.max(...inventory.map(i => i.id)) + 1 : 1;

    const newItem = {
        id: newId,
        inventory_name: inventory_name,
        description: description || '',
        photo: req.file ? req.file.filename : null
    };

    inventory.push(newItem);
    saveInventory(inventory);

    res.status(201).json(newItem);
});

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Отримання списку всіх інвентаризованих речей
 *     responses:
 *       200:
 *         description: Список речей
 */
app.get('/inventory', (req, res) => {
    const inventory = readInventory();
    const result = inventory.map(item => ({
        ...item,
        photo_url: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
    }));
    res.json(result);
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Отримання інформації про конкретну річ
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Інформація про річ
 *       404:
 *         description: Річ не знайдена
 */
app.get('/inventory/:id', (req, res) => {
    const inventory = readInventory();
    const item = inventory.find(i => i.id === parseInt(req.params.id));

    if (!item) {
        return res.status(404).send('Річ не знайдена');
    }

    const result = {
        ...item,
        photo_url: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
    };

    res.json(result);
});

/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: Оновлення імені або опису конкретної речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: Дані оновлено
 *       404:
 *         description: Річ не знайдена
 */
app.put('/inventory/:id', (req, res) => {
    const inventory = readInventory();
    const index = inventory.findIndex(i => i.id === parseInt(req.params.id));

    if (index === -1) {
        return res.status(404).send('Річ не знайдена');
    }

    const { inventory_name, description } = req.body;

    if (inventory_name) inventory[index].inventory_name = inventory_name;
    if (description !== undefined) inventory[index].description = description;

    saveInventory(inventory);
    res.json(inventory[index]);
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримання фото зображення конкретної речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Фото речі
 *       404:
 *         description: Фото не знайдено
 */
app.get('/inventory/:id/photo', (req, res) => {
    const inventory = readInventory();
    const item = inventory.find(i => i.id === parseInt(req.params.id));

    if (!item || !item.photo) {
        return res.status(404).send('Фото не знайдено');
    }

    // Абсолютний шлях до файлу
    const photoPath = path.resolve(options.cache, item.photo);

    // Перевірка на існування файлу
    if (!fs.existsSync(photoPath)) {
        return res.status(404).send('Фото не знайдено');
    }

    // Відправка файлу
    res.sendFile(photoPath, err => {
        if (err) {
            console.error('Помилка при відправці фото:', err);
            res.status(500).send('Сталася помилка при відправці фото');
        }
    });
});
/*app.get('/inventory/:id/photo', (req, res) => {
    const inventory = readInventory();
    const item = inventory.find(i => i.id === parseInt(req.params.id));

    if (!item || !item.photo) {
        return res.status(404).send('Фото не знайдено');
    }

    const photoPath = path.join(options.cache, item.photo);

    if (!fs.existsSync(photoPath)) {
        return res.status(404).send('Фото не знайдено');
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.sendFile(photoPath);
});*/

/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: Оновлення фото зображення конкретної речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               photo:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Фото оновлено
 *       404:
 *         description: Річ не знайдена
 */
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
    const inventory = readInventory();
    const index = inventory.findIndex(i => i.id === parseInt(req.params.id));

    if (index === -1) {
        return res.status(404).send('Річ не знайдена');
    }

    // Видаляємо старе фото
    if (inventory[index].photo) {
        const oldPhotoPath = path.join(options.cache, inventory[index].photo);
        if (fs.existsSync(oldPhotoPath)) {
            fs.unlinkSync(oldPhotoPath);
        }
    }

    inventory[index].photo = req.file ? req.file.filename : null;
    saveInventory(inventory);

    res.json(inventory[index]);
});

/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: Видалення інвентаризованої речі зі списку
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Річ видалено
 *       404:
 *         description: Річ не знайдена
 */
app.delete('/inventory/:id', (req, res) => {
    const inventory = readInventory();
    const index = inventory.findIndex(i => i.id === parseInt(req.params.id));

    if (index === -1) {
        return res.status(404).send('Річ не знайдена');
    }

    // Видаляємо фото, якщо є
    if (inventory[index].photo) {
        const photoPath = path.join(options.cache, inventory[index].photo);
        if (fs.existsSync(photoPath)) {
            fs.unlinkSync(photoPath);
        }
    }

    const deleted = inventory.splice(index, 1);
    saveInventory(inventory);

    res.json({ message: 'Річ видалено', item: deleted[0] });
});

/**
 * @swagger
 * /search:
 *   get:
 *     summary: Обробка запиту пошуку пристрою за ID (GET з форми)
 *     parameters:
 *       - in: query
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: includePhoto
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Результати пошуку
 *       404:
 *         description: Річ не знайдена
 */
app.get('/search', (req, res) => {
    const { id, includePhoto } = req.query;
    const inventory = readInventory();
    const item = inventory.find(i => i.id === parseInt(id));

    if (!item) {
        return res.status(404).send('<h1>Річ не знайдена</h1>');
    }

    let html = `
    <!DOCTYPE html>
    <html>
    <body>
    <h1>Результати пошуку</h1>
    <p><strong>ID:</strong> ${item.id}</p>
    <p><strong>Name:</strong> ${item.inventory_name}</p>
    <p><strong>Description:</strong> ${item.description}</p>
    `;

    if (includePhoto === 'on' && item.photo) {
        html += `<p><strong>Photo:</strong> <a href="/inventory/${item.id}/photo" target="_blank">View Photo</a></p>`;
        html += `<p><img src="/inventory/${item.id}/photo" style="max-width: 400px;" /></p>`;
    }

    html += `
    <br>
    <a href="/SearchForm.html">Search Again</a> |
    <a href="/RegisterForm.html">Register New Item</a> |
    <a href="/inventory">View All Inventory</a>
    </body>
    </html>
    `;

    res.send(html);
});

// Обробка невідомих методів
app.use((req, res) => {
    res.status(405).send('Method Not Allowed');
});

// Запуск сервера
app.listen(options.port, options.host, () => {
    console.log(`Сервер Олі запущено на http://${options.host}:${options.port}`);
    console.log(`Документація API: http://${options.host}:${options.port}/docs`);
});

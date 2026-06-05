import express from 'express';
import bcrypt from 'bcryptjs';
import { get, run } from '../database.js';
import { generateToken, authMiddleware } from '../middleware/auth.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }

    const user = await get('SELECT * FROM users WHERE username = ?', [username]);

    if (!user) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const isValidPassword = bcrypt.compareSync(password, user.password);

    if (!isValidPassword) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const token = generateToken(user);

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        name: user.name,
        contact: user.contact,
        credit_rating: user.credit_rating
      }
    });
  } catch (err) {
    console.error('登录失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { username, password, role, name, contact } = req.body;

    if (!username || !password || !role || !name) {
      return res.status(400).json({ error: '缺少必要信息' });
    }

    if (!['importer', 'stall'].includes(role)) {
      return res.status(400).json({ error: '无效的用户角色' });
    }

    const existingUser = await get('SELECT id FROM users WHERE username = ?', [username]);

    if (existingUser) {
      return res.status(400).json({ error: '用户名已存在' });
    }

    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = bcrypt.hashSync(password, salt);

    const result = await run(`
      INSERT INTO users (username, password, role, name, contact, credit_rating)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [username, hashedPassword, role, name, contact || '', role === 'stall' ? 80 : 100]);

    const user = {
      id: result.id,
      username,
      role,
      name,
      contact: contact || '',
      credit_rating: role === 'stall' ? 80 : 100
    };

    const token = generateToken(user);

    res.status(201).json({
      token,
      user
    });
  } catch (err) {
    console.error('注册失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await get(`
      SELECT id, username, role, name, contact, credit_rating, created_at
      FROM users WHERE id = ?
    `, [req.user.id]);

    if (!user) {
      return res.status(404).json({ error: '用户不存在' });
    }

    res.json(user);
  } catch (err) {
    console.error('获取用户信息失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;

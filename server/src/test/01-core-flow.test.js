import { expect } from 'chai';
import {
  initTestDb,
  cleanupTestDb,
  createTestUser,
  createTestBatch,
  createTestOrder,
  authRequest,
  getBatchRemaining,
  getBatchSoldQuantity,
  getTransactionsForBatch,
  getSql,
  runSql
} from './helpers.js';
import createTestApp from './testApp.js';
import { checkAndUpdateBatchStatus } from '../utils/batchStatus.js';

const TEST_ID = 'coreflow';

describe('Core Flow: 批次上架→多档口出价→按价+信用配货→库存扣减', function () {
  let app;
  let importer, stallA, stallB, stallC;
  let importerReq, stallAReq, stallBReq, stallCReq;
  let testBatch, orderA, orderB, orderC;

  before(async function () {
    this.timeout(10000);
    await initTestDb(TEST_ID);
    app = createTestApp();

    importer = await createTestUser('importer', 'test_importer_01', '测试进口商');
    stallA = await createTestUser('stall', 'test_stall_a', '测试档口A-王氏', 95);
    stallB = await createTestUser('stall', 'test_stall_b', '测试档口B-李氏', 88);
    stallC = await createTestUser('stall', 'test_stall_c', '测试档口C-张氏', 75);

    importerReq = authRequest(app, importer.token);
    stallAReq = authRequest(app, stallA.token);
    stallBReq = authRequest(app, stallB.token);
    stallCReq = authRequest(app, stallC.token);
  });

  after(async function () {
    await cleanupTestDb(TEST_ID);
  });

  describe('1. 进口商登记批次上架', function () {
    it('应成功创建一批泰国榴莲批次，状态为selling，剩余库存正确', async function () {
      const res = await importerReq.post('/api/batches').send({
        category: '榴莲',
        origin: '泰国',
        arrival_date: '2026-06-03',
        total_quantity: 500,
        shelf_life_days: 15,
        remaining_shelf_life: 12,
        cost_price: 280,
        current_price: 350
      });

      expect(res.status).to.equal(201);
      expect(res.body).to.have.property('id');
      expect(res.body.category).to.equal('榴莲');
      expect(res.body.total_quantity).to.equal(500);
      expect(res.body.remaining_quantity).to.equal(500);
      expect(res.body.status).to.equal('selling');
      expect(res.body.is_on_sale).to.equal(1);
      expect(res.body.current_price).to.equal(350);

      testBatch = res.body;
    });

    it('档口应能看到该在售批次', async function () {
      const res = await stallAReq.get('/api/batches/on-sale');
      expect(res.status).to.equal(200);
      const batches = res.body.filter(b => b.id === testBatch.id);
      expect(batches.length).to.equal(1);
      expect(batches[0].importer_name).to.equal('测试进口商');
    });
  });

  describe('2. 多个档口同时下单出价', function () {
    it('档口A出价360元，订200箱', async function () {
      const res = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 200,
        bid_price: 360
      });

      expect(res.status).to.equal(201);
      expect(res.body.status).to.equal('pending');
      expect(res.body.quantity).to.equal(200);
      expect(res.body.bid_price).to.equal(360);
      expect(res.body.stall_name).to.equal('测试档口A-王氏');
      orderA = res.body;
    });

    it('档口B出价370元，订150箱（出价更高）', async function () {
      const res = await stallBReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 150,
        bid_price: 370
      });

      expect(res.status).to.equal(201);
      expect(res.body.status).to.equal('pending');
      expect(res.body.bid_price).to.equal(370);
      orderB = res.body;
    });

    it('档口C出价355元，订300箱（总需求超卖）', async function () {
      const res = await stallCReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 300,
        bid_price: 355
      });

      expect(res.status).to.equal(201);
      expect(res.body.status).to.equal('pending');
      orderC = res.body;
    });

    it('进口商应能看到3个待确认订单', async function () {
      const res = await importerReq.get('/api/orders').query({ status: 'pending' });
      expect(res.status).to.equal(200);
      const batchOrders = res.body.filter(o => o.batch_id === testBatch.id);
      expect(batchOrders.length).to.equal(3);
    });
  });

  describe('3. 进口商按出价高低+信用分确认配货', function () {
    it('先确认档口B的订单（出价370最高，信用88）', async function () {
      const res = await importerReq.put(`/api/orders/${orderB.id}/confirm`);
      expect(res.status).to.equal(200);
      expect(res.body.status).to.equal('confirmed');
      expect(res.body.confirmed_at).to.be.a('string');

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(500 - 150);

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(1);
      expect(transactions[0].profit).to.equal((370 - 280) * 150);
    });

    it('再确认档口A的订单（出价360次之，信用95）', async function () {
      const res = await importerReq.put(`/api/orders/${orderA.id}/confirm`);
      expect(res.status).to.equal(200);
      expect(res.body.status).to.equal('confirmed');

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(500 - 150 - 200);

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(2);
      const totalProfit = transactions.reduce((sum, t) => sum + t.profit, 0);
      expect(totalProfit).to.equal((370 - 280) * 150 + (360 - 280) * 200);
    });

    it('最后确认档口C的300箱时，库存仅剩150箱，应拒绝超额部分', async function () {
      const res = await importerReq.put(`/api/orders/${orderC.id}/confirm`);
      expect(res.status).to.equal(400);
      expect(res.body.error).to.include('库存不足');

      const updatedOrder = await getSql('SELECT * FROM orders WHERE id = ?', [orderC.id]);
      expect(updatedOrder.status).to.equal('rejected');
      expect(updatedOrder.rejection_reason).to.equal('库存不足');

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(150);

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(2);
    });

    it('确认后批次状态应为sold_out，remaining_quantity自动更新为0', async function () {
      await runSql(
        `UPDATE orders SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'rejected'`,
        [orderC.id]
      );
      await runSql(
        `UPDATE orders SET quantity = 150 WHERE id = ?`,
        [orderC.id]
      );
      await runSql(
        `INSERT INTO transactions (batch_id, order_id, cost_price, sell_price, quantity, profit)
         VALUES (?, ?, 280, 355, 150, ?)`,
        [testBatch.id, orderC.id, (355 - 280) * 150]
      );

      await checkAndUpdateBatchStatus();

      const batch = await getSql('SELECT * FROM batches WHERE id = ?', [testBatch.id]);
      expect(batch.status).to.equal('sold_out');
      expect(batch.remaining_quantity).to.equal(0);

      const soldQty = await getBatchSoldQuantity(testBatch.id);
      expect(soldQty).to.equal(500);
    });
  });

  describe('4. 订单状态流转验证', function () {
    it('已确认订单可标记为发货', async function () {
      const res = await importerReq.put(`/api/orders/${orderB.id}/deliver`);
      expect(res.status).to.equal(200);
      expect(res.body.status).to.equal('delivered');
    });

    it('被拒绝的订单不能再确认', async function () {
      const rejectedOrder = await createTestOrder(stallC.id, testBatch.id, 10, 350);
      await importerReq.put(`/api/orders/${rejectedOrder.id}/reject`).send({
        rejection_reason: '价格未达标'
      });

      const res = await importerReq.put(`/api/orders/${rejectedOrder.id}/confirm`);
      expect(res.status).to.equal(404);
    });
  });

  describe('5. 交易记录完整性验证', function () {
    it('每笔确认订单都有对应的交易记录，利润计算正确', async function () {
      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(3);

      const totalRevenue = transactions.reduce((sum, t) => sum + t.sell_price * t.quantity, 0);
      const totalCost = transactions.reduce((sum, t) => sum + t.cost_price * t.quantity, 0);
      const totalProfit = transactions.reduce((sum, t) => sum + t.profit, 0);

      expect(totalRevenue).to.equal(370 * 150 + 360 * 200 + 355 * 150);
      expect(totalCost).to.equal(280 * (150 + 200 + 150));
      expect(totalProfit).to.equal(totalRevenue - totalCost);
    });
  });
});

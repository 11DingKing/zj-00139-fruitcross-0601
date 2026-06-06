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
  getSql,
  allSql,
  delay
} from './helpers.js';
import createTestApp from './testApp.js';

const TEST_ID = 'concurrency';

describe('Concurrency: 多档口同时抢货→库存防超卖防负数', function () {
  let app;
  let importer, stallA, stallB, stallC, stallD, stallE;
  let importerReq;
  const TOTAL_QTY = 100;

  before(async function () {
    this.timeout(10000);
    await initTestDb(TEST_ID);
    app = createTestApp();

    importer = await createTestUser('importer', 'test_importer_02', '并发测试进口商');
    stallA = await createTestUser('stall', 'test_stall_conc_a', '抢货档口A', 95);
    stallB = await createTestUser('stall', 'test_stall_conc_b', '抢货档口B', 90);
    stallC = await createTestUser('stall', 'test_stall_conc_c', '抢货档口C', 85);
    stallD = await createTestUser('stall', 'test_stall_conc_d', '抢货档口D', 80);
    stallE = await createTestUser('stall', 'test_stall_conc_e', '抢货档口E', 75);

    importerReq = authRequest(app, importer.token);
  });

  after(async function () {
    await cleanupTestDb(TEST_ID);
  });

  describe('1. 并发下单时库存检查', function () {
    let testBatch;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '山竹',
        origin: '泰国',
        total_quantity: TOTAL_QTY,
        shelf_life_days: 20,
        remaining_shelf_life: 18,
        cost_price: 120,
        current_price: 160
      });
    });

    it('5个档口各下单40箱，总需求200箱远超库存100箱', async function () {
      const stalls = [stallA, stallB, stallC, stallD, stallE];
      const orderPromises = stalls.map((stall, idx) => {
        const req = authRequest(app, stall.token);
        return req.post('/api/orders').send({
          batch_id: testBatch.id,
          quantity: 40,
          bid_price: 160 + idx
        });
      });

      const results = await Promise.all(orderPromises);

      results.forEach(res => {
        expect(res.status).to.equal(201);
        expect(res.body.status).to.equal('pending');
      });

      const orders = await allSql(
        'SELECT * FROM orders WHERE batch_id = ? AND status = ?',
        [testBatch.id, 'pending']
      );
      expect(orders.length).to.equal(5);
    });

    it('并发确认5笔订单，总确认量不能超过100箱，库存不能为负', async function () {
      const pendingOrders = await allSql(
        'SELECT * FROM orders WHERE batch_id = ? AND status = ? ORDER BY bid_price DESC',
        [testBatch.id, 'pending']
      );

      expect(pendingOrders.length).to.equal(5);

      const confirmPromises = pendingOrders.map(order =>
        importerReq.put(`/api/orders/${order.id}/confirm`)
      );

      const results = await Promise.all(confirmPromises);

      const successCount = results.filter(r => r.status === 200).length;
      const failCount = results.filter(r => r.status === 400).length;

      expect(successCount + failCount).to.equal(5);

      const confirmedQty = await getBatchSoldQuantity(testBatch.id);
      expect(confirmedQty).to.be.at.most(TOTAL_QTY);
      expect(confirmedQty).to.be.greaterThan(0);

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.be.at.least(0);
      expect(remaining).to.equal(TOTAL_QTY - confirmedQty);

      const confirmedOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'confirmed'",
        [testBatch.id]
      );
      const rejectedOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'rejected'",
        [testBatch.id]
      );

      expect(confirmedOrders.length + rejectedOrders.length).to.equal(5);

      const totalConfirmedQty = confirmedOrders.reduce((sum, o) => sum + o.quantity, 0);
      expect(totalConfirmedQty).to.equal(confirmedQty);
      expect(totalConfirmedQty).to.be.at.most(TOTAL_QTY);
    });

    it('库存绝不能为负数', async function () {
      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.be.at.least(0);

      const batch = await getSql('SELECT * FROM batches WHERE id = ?', [testBatch.id]);
      expect(batch.remaining_quantity).to.be.at.least(0);
    });
  });

  describe('2. 极限测试：订单总量刚好等于库存', function () {
    let testBatch;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '车厘子',
        origin: '智利',
        total_quantity: 100,
        shelf_life_days: 25,
        remaining_shelf_life: 20,
        cost_price: 180,
        current_price: 220
      });
    });

    it('创建10笔各10箱的订单，并发确认刚好分完', async function () {
      const stalls = [stallA, stallB, stallC, stallD, stallE];

      for (let i = 0; i < 10; i++) {
        const stall = stalls[i % 5];
        await createTestOrder(stall.id, testBatch.id, 10, 220 + i);
      }

      const pendingOrders = await allSql(
        'SELECT * FROM orders WHERE batch_id = ? AND status = ? ORDER BY bid_price DESC',
        [testBatch.id, 'pending']
      );
      expect(pendingOrders.length).to.equal(10);

      const confirmPromises = pendingOrders.map(order =>
        importerReq.put(`/api/orders/${order.id}/confirm`)
      );

      const results = await Promise.all(confirmPromises);
      const successCount = results.filter(r => r.status === 200).length;

      expect(successCount).to.equal(10);

      const confirmedQty = await getBatchSoldQuantity(testBatch.id);
      expect(confirmedQty).to.equal(100);

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(0);

      const batch = await getSql('SELECT * FROM batches WHERE id = ?', [testBatch.id]);
      expect(batch.status).to.equal('sold_out');
    });
  });

  describe('3. 拍卖模式下的并发出价', function () {
    let testBatch;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '蓝莓',
        origin: '秘鲁',
        total_quantity: 50,
        shelf_life_days: 14,
        remaining_shelf_life: 10,
        cost_price: 80,
        current_price: 120
      });

      const startTime = new Date();
      const endTime = new Date(startTime.getTime() + 60 * 60000);

      await importerReq.post(`/api/auctions/batches/${testBatch.id}/start`).send({
        duration_minutes: 60,
        min_bid_price: 100
      });
    });

    it('5个档口同时出价，每笔都应有正确的拍卖分数和排名', async function () {
      const stalls = [
        { stall: stallA, quantity: 20, bidPrice: 130 },
        { stall: stallB, quantity: 15, bidPrice: 135 },
        { stall: stallC, quantity: 25, bidPrice: 125 },
        { stall: stallD, quantity: 18, bidPrice: 140 },
        { stall: stallE, quantity: 22, bidPrice: 138 }
      ];

      const bidPromises = stalls.map(({ stall, quantity, bidPrice }) => {
        const req = authRequest(app, stall.token);
        return req.post('/api/auctions/bid').send({
          batch_id: testBatch.id,
          quantity,
          bid_price: bidPrice
        });
      });

      const results = await Promise.all(bidPromises);

      results.forEach(res => {
        expect(res.status).to.equal(201);
        expect(res.body.status).to.equal('bidding');
        expect(res.body.is_auction_bid).to.equal(1);
      });

      const queueRes = await importerReq.get(`/api/auctions/batches/${testBatch.id}/queue`);
      expect(queueRes.status).to.equal(200);

      const queue = queueRes.body.queue;
      expect(queue.length).to.equal(5);

      for (let i = 0; i < queue.length; i++) {
        expect(queue[i].auction_rank).to.equal(i + 1);
        if (i > 0) {
          expect(queue[i].auction_score).to.be.at.most(queue[i - 1].auction_score);
        }
      }
    });

    it('拍卖结算时按排名分配，库存不超卖', async function () {
      await importerReq.post(`/api/auctions/batches/${testBatch.id}/end`);
      await delay(100);

      const settleRes = await importerReq.post(`/api/auctions/batches/${testBatch.id}/settle`);
      expect(settleRes.status).to.equal(200);
      expect(settleRes.body.remainingStock).to.be.at.least(0);

      const wonQty = await getSql(
        "SELECT COALESCE(SUM(quantity), 0) as total FROM orders WHERE batch_id = ? AND status = 'won'",
        [testBatch.id]
      );
      expect(wonQty.total).to.be.at.most(50);

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.be.at.least(0);
    });
  });

  describe('4. 下单时的库存检查', function () {
    let testBatch;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '芒果',
        origin: '菲律宾',
        total_quantity: 50,
        shelf_life_days: 10,
        remaining_shelf_life: 7,
        cost_price: 60,
        current_price: 90
      });
    });

    it('已售出40箱后，不能下单超过10箱', async function () {
      await createTestOrder(stallA.id, testBatch.id, 40, 90);
      const order = await getSql(
        "SELECT * FROM orders WHERE batch_id = ? ORDER BY id DESC LIMIT 1",
        [testBatch.id]
      );
      await importerReq.put(`/api/orders/${order.id}/confirm`);

      const reqC = authRequest(app, stallC.token);
      const res = await reqC.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 20,
        bid_price: 95
      });

      expect(res.status).to.equal(400);
      expect(res.body.error).to.include('库存不足');
      expect(res.body.available).to.equal(10);
    });

    it('可以下单正好10箱', async function () {
      const reqB = authRequest(app, stallB.token);
      const res = await reqB.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 10,
        bid_price: 95
      });

      expect(res.status).to.equal(201);
    });

    it('售罄后不能再下单', async function () {
      const pendingOrder = await getSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
        [testBatch.id]
      );
      await importerReq.put(`/api/orders/${pendingOrder.id}/confirm`);

      const reqD = authRequest(app, stallD.token);
      const res = await reqD.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 1,
        bid_price: 100
      });

      expect(res.status).to.be.oneOf([400, 404]);
      expect(res.body.error).to.satisfy(msg => 
        msg.includes('已售罄') || msg.includes('不存在') || msg.includes('下架')
      );
    });
  });
});

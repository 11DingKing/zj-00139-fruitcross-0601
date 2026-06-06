import { expect } from 'chai';
import {
  initTestDb,
  cleanupTestDb,
  createTestUser,
  createTestBatch,
  authRequest,
  getBatchRemaining,
  getBatchSoldQuantity,
  getTransactionsForBatch,
  getSql,
  allSql,
  runSql
} from './helpers.js';
import createTestApp from './testApp.js';
import { checkAndUpdateBatchStatus } from '../utils/batchStatus.js';

const TEST_ID = 'reversepath';

describe('Reverse Path: 订单拒绝→配货落空→销售额毛利回退', function () {
  let app;
  let importer, stallA, stallB, stallC;
  let importerReq, stallAReq, stallBReq, stallCReq;

  before(async function () {
    this.timeout(10000);
    await initTestDb(TEST_ID);
    app = createTestApp();

    importer = await createTestUser('importer', 'test_importer_04', '反向路径测试进口商');
    stallA = await createTestUser('stall', 'test_stall_rev_a', '反向测试档口A', 95);
    stallB = await createTestUser('stall', 'test_stall_rev_b', '反向测试档口B', 85);
    stallC = await createTestUser('stall', 'test_stall_rev_c', '反向测试档口C', 75);

    importerReq = authRequest(app, importer.token);
    stallAReq = authRequest(app, stallA.token);
    stallBReq = authRequest(app, stallB.token);
    stallCReq = authRequest(app, stallC.token);
  });

  after(async function () {
    await cleanupTestDb(TEST_ID);
  });

  describe('1. 待确认订单被拒绝', function () {
    let testBatch, order1, order2, order3;
    const TOTAL_QTY = 200;
    const COST_PRICE = 150;
    const CURRENT_PRICE = 200;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '橙子',
        origin: '澳大利亚',
        total_quantity: TOTAL_QTY,
        shelf_life_days: 30,
        remaining_shelf_life: 25,
        cost_price: COST_PRICE,
        current_price: CURRENT_PRICE
      });
    });

    it('创建3个待确认订单', async function () {
      const res1 = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 50,
        bid_price: 190
      });
      const res2 = await stallBReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 80,
        bid_price: 200
      });
      const res3 = await stallCReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 100,
        bid_price: 180
      });

      expect(res1.status).to.equal(201);
      expect(res2.status).to.equal(201);
      expect(res3.status).to.equal(201);

      order1 = res1.body;
      order2 = res2.body;
      order3 = res3.body;
    });

    it('拒绝出价过低的订单1（190<200）', async function () {
      const res = await importerReq.put(`/api/orders/${order1.id}/reject`).send({
        rejection_reason: '出价低于指导价'
      });

      expect(res.status).to.equal(200);
      expect(res.body.status).to.equal('rejected');
      expect(res.body.rejection_reason).to.equal('出价低于指导价');

      const order = await getSql('SELECT * FROM orders WHERE id = ?', [order1.id]);
      expect(order.status).to.equal('rejected');

      const tx = await getSql('SELECT * FROM transactions WHERE order_id = ?', [order1.id]);
      expect(tx).to.be.undefined;

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(TOTAL_QTY);
    });

    it('确认订单2，库存扣减80', async function () {
      const res = await importerReq.put(`/api/orders/${order2.id}/confirm`);
      expect(res.status).to.equal(200);
      expect(res.body.status).to.equal('confirmed');

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(TOTAL_QTY - 80);

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(1);
      expect(transactions[0].profit).to.equal((200 - COST_PRICE) * 80);
    });

    it('拒绝订单3，库存保持不变', async function () {
      const res = await importerReq.put(`/api/orders/${order3.id}/reject`).send({
        rejection_reason: '库存有限，优先满足高价订单'
      });

      expect(res.status).to.equal(200);
      expect(res.body.status).to.equal('rejected');

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(TOTAL_QTY - 80);

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(1);
    });

    it('统计数据中不包含被拒绝订单', async function () {
      const res = await importerReq.get('/api/stats/overview');
      expect(res.status).to.equal(200);

      const soldQty = await getBatchSoldQuantity(testBatch.id);
      expect(soldQty).to.equal(80);

      const allOrders = await allSql(
        'SELECT status, COUNT(*) as count FROM orders WHERE batch_id = ? GROUP BY status',
        [testBatch.id]
      );

      const statusMap = {};
      allOrders.forEach(o => { statusMap[o.status] = o.count; });
      expect(statusMap.confirmed).to.equal(1);
      expect(statusMap.rejected).to.equal(2);
      expect(statusMap.pending).to.be.undefined;
    });
  });

  describe('2. 拍卖配货落空（未得标）', function () {
    let testBatch, losingBidderId;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '车厘子',
        origin: '智利',
        total_quantity: 50,
        shelf_life_days: 25,
        remaining_shelf_life: 20,
        cost_price: 180,
        current_price: 220
      });

      await importerReq.post(`/api/auctions/batches/${testBatch.id}/start`).send({
        duration_minutes: 60,
        min_bid_price: 200
      });
    });

    it('3个档口出价，总需求远超库存', async function () {
      const bids = [
        { stall: stallA, quantity: 20, bidPrice: 230, req: stallAReq },
        { stall: stallB, quantity: 18, bidPrice: 240, req: stallBReq },
        { stall: stallC, quantity: 15, bidPrice: 225, req: stallCReq }
      ];

      const bidPromises = bids.map(bid =>
        bid.req.post('/api/auctions/bid').send({
          batch_id: testBatch.id,
          quantity: bid.quantity,
          bid_price: bid.bidPrice
        })
      );

      const results = await Promise.all(bidPromises);
      results.forEach(res => expect(res.status).to.equal(201));

      const queueRes = await importerReq.get(`/api/auctions/batches/${testBatch.id}/queue`);
      expect(queueRes.body.queue.length).to.equal(3);

      losingBidderId = queueRes.body.queue[2].stall_id;
    });

    it('拍卖结束并结算，排名最后的档口落空', async function () {
      await importerReq.post(`/api/auctions/batches/${testBatch.id}/end`);
      const settleRes = await importerReq.post(`/api/auctions/batches/${testBatch.id}/settle`);

      expect(settleRes.status).to.equal(200);
      expect(settleRes.body.totalWon).to.be.greaterThan(0);

      const finalOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status IN ('won', 'lost')",
        [testBatch.id]
      );
      expect(finalOrders.length).to.be.greaterThan(0);

      const wonOrders = finalOrders.filter(o => o.status === 'won');
      const lostOrders = finalOrders.filter(o => o.status === 'lost');

      const totalWonQty = wonOrders.reduce((sum, o) => sum + o.quantity, 0);
      expect(totalWonQty).to.be.at.most(50);
      expect(totalWonQty).to.be.greaterThan(0);

      if (lostOrders.length > 0) {
        lostOrders.forEach(lo => {
          expect(lo.rejection_reason).to.equal('未竞得');
        });
      }
    });

    it('确认得标订单，交易记录只对应得标订单', async function () {
      const wonOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'won'",
        [testBatch.id]
      );

      for (const order of wonOrders) {
        const res = await importerReq.put(`/api/auctions/orders/${order.id}/confirm-win`);
        expect(res.status).to.equal(200);
        expect(res.body.status).to.equal('confirmed');
      }

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions.length).to.equal(wonOrders.length);

      const totalTxQty = transactions.reduce((sum, t) => sum + t.quantity, 0);
      const soldQty = await getBatchSoldQuantity(testBatch.id);
      expect(totalTxQty).to.equal(soldQty);
    });

    it('落空订单不计入销售额和毛利', async function () {
      const res = await importerReq.get('/api/stats/overview');
      expect(res.status).to.equal(200);

      const transactions = await getTransactionsForBatch(testBatch.id);
      const totalRevenue = transactions.reduce((sum, t) => sum + t.sell_price * t.quantity, 0);
      const totalProfit = transactions.reduce((sum, t) => sum + t.profit, 0);

      expect(parseFloat(res.body.totalRevenue)).to.be.at.least(totalRevenue);
      expect(parseFloat(res.body.totalProfit)).to.be.at.least(totalProfit);

      const lostOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'lost'",
        [testBatch.id]
      );

      for (const lost of lostOrders) {
        const txForLost = await getSql(
          'SELECT * FROM transactions WHERE order_id = ?',
          [lost.id]
        );
        expect(txForLost).to.be.undefined;
      }
    });
  });

  describe('3. 确认时库存不足导致配货落空', function () {
    let testBatch, orders;
    const TOTAL_QTY = 100;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '芒果',
        origin: '菲律宾',
        total_quantity: TOTAL_QTY,
        shelf_life_days: 10,
        remaining_shelf_life: 8,
        cost_price: 60,
        current_price: 90
      });
    });

    it('创建4笔订单，总需求250箱', async function () {
      orders = [];
      const qtys = [60, 50, 70, 70];
      const stalls = [stallAReq, stallBReq, stallCReq, stallAReq];

      for (let i = 0; i < 4; i++) {
        const res = await stalls[i].post('/api/orders').send({
          batch_id: testBatch.id,
          quantity: qtys[i],
          bid_price: 95
        });
        orders.push(res.body);
      }

      expect(orders.length).to.equal(4);
    });

    it('按顺序确认，前两笔合计110超过100，第二笔应被拒绝', async function () {
      const confirmRes1 = await importerReq.put(`/api/orders/${orders[0].id}/confirm`);
      expect(confirmRes1.status).to.equal(200);

      const confirmRes2 = await importerReq.put(`/api/orders/${orders[1].id}/confirm`);
      expect(confirmRes2.status).to.equal(400);
      expect(confirmRes2.body.error).to.include('库存不足');

      const order2 = await getSql('SELECT * FROM orders WHERE id = ?', [orders[1].id]);
      expect(order2.status).to.equal('rejected');

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(40);
    });

    it('第三笔70箱超过剩余40箱，也被拒绝', async function () {
      const confirmRes3 = await importerReq.put(`/api/orders/${orders[2].id}/confirm`);
      expect(confirmRes3.status).to.equal(400);

      const order3 = await getSql('SELECT * FROM orders WHERE id = ?', [orders[2].id]);
      expect(order3.status).to.equal('rejected');
    });

    it('第四笔70箱，但先确认60箱后只剩40箱，也被拒绝', async function () {
      const confirmRes4 = await importerReq.put(`/api/orders/${orders[3].id}/confirm`);
      expect(confirmRes4.status).to.equal(400);

      const tx = await getTransactionsForBatch(testBatch.id);
      expect(tx.length).to.equal(1);
      expect(tx[0].quantity).to.equal(60);
    });

    it('落空订单对应的交易记录必须被清理', async function () {
      const rejectedOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'rejected'",
        [testBatch.id]
      );

      for (const order of rejectedOrders) {
        const tx = await getSql('SELECT * FROM transactions WHERE order_id = ?', [order.id]);
        expect(tx).to.be.undefined;
      }

      const allTx = await getTransactionsForBatch(testBatch.id);
      const totalQty = allTx.reduce((sum, t) => sum + t.quantity, 0);
      const soldQty = await getBatchSoldQuantity(testBatch.id);
      expect(totalQty).to.equal(soldQty);
      expect(totalQty).to.equal(60);
    });
  });

  describe('4. 拒绝订单后销售额和毛利正确回退', function () {
    let testBatch, initialRevenue, initialProfit, orderId;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '葡萄',
        origin: '美国',
        total_quantity: 200,
        shelf_life_days: 14,
        remaining_shelf_life: 10,
        cost_price: 50,
        current_price: 80
      });
    });

    it('先获取初始统计值', async function () {
      const res = await importerReq.get('/api/stats/overview');
      initialRevenue = parseFloat(res.body.totalRevenue);
      initialProfit = parseFloat(res.body.totalProfit);
    });

    it('确认一笔100箱的订单，销售额和毛利增加', async function () {
      const order = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 100,
        bid_price: 80
      });

      const confirmRes = await importerReq.put(`/api/orders/${order.body.id}/confirm`);
      expect(confirmRes.status).to.equal(200);

      const res = await importerReq.get('/api/stats/overview');
      const newRevenue = parseFloat(res.body.totalRevenue);
      const newProfit = parseFloat(res.body.totalProfit);

      expect(newRevenue).to.equal(initialRevenue + 80 * 100);
      expect(newProfit).to.equal(initialProfit + (80 - 50) * 100);

      orderId = order.body.id;
    });

    it('批次详情中的利润数据正确', async function () {
      const res = await importerReq.get(`/api/batches/${testBatch.id}`);
      expect(res.status).to.equal(200);

      const profitData = res.body.profitData;
      expect(profitData.totalSold).to.equal(100);
      expect(profitData.totalRevenue).to.equal(80 * 100);
      expect(profitData.totalProfit).to.equal((80 - 50) * 100);
      expect(parseFloat(profitData.turnoverRate)).to.equal(50);
    });

    it('手动删除交易记录模拟回退，验证数据一致性', async function () {
      await runSql('DELETE FROM transactions WHERE order_id = ?', [orderId]);
      await runSql("UPDATE orders SET status = 'rejected', rejection_reason = '手动取消' WHERE id = ?", [orderId]);

      await checkAndUpdateBatchStatus();

      const res = await importerReq.get(`/api/batches/${testBatch.id}`);
      const profitData = res.body.profitData;

      expect(profitData.totalSold).to.equal(0);
      expect(profitData.totalRevenue).to.equal(0);
      expect(profitData.totalProfit).to.equal(0);
      expect(parseFloat(profitData.turnoverRate)).to.equal(0);

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(200);
    });
  });
});

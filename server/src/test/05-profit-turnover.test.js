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
  getLossesForBatch,
  getSql,
  allSql,
  runSql
} from './helpers.js';
import createTestApp from './testApp.js';
import { checkAndUpdateBatchStatus, calculateBatchProfit } from '../utils/batchStatus.js';

const TEST_ID = 'profitturnover';

describe('P&L & Turnover: 批次盈亏核算→品类动销率', function () {
  let app;
  let importer, stallA, stallB, stallC;
  let importerReq, stallAReq, stallBReq, stallCReq;

  before(async function () {
    this.timeout(10000);
    await initTestDb(TEST_ID);
    app = createTestApp();

    importer = await createTestUser('importer', 'test_importer_05', '盈亏测试进口商');
    stallA = await createTestUser('stall', 'test_stall_pl_a', '盈亏测试档口A', 92);
    stallB = await createTestUser('stall', 'test_stall_pl_b', '盈亏测试档口B', 88);
    stallC = await createTestUser('stall', 'test_stall_pl_c', '盈亏测试档口C', 80);

    importerReq = authRequest(app, importer.token);
    stallAReq = authRequest(app, stallA.token);
    stallBReq = authRequest(app, stallB.token);
    stallCReq = authRequest(app, stallC.token);
  });

  after(async function () {
    await cleanupTestDb(TEST_ID);
  });

  describe('1. 单批次完整生命周期盈亏核算', function () {
    let testBatch;
    const TOTAL_QTY = 400;
    const COST_PRICE = 200;
    const CURRENT_PRICE = 280;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '榴莲',
        origin: '泰国',
        total_quantity: TOTAL_QTY,
        shelf_life_days: 15,
        remaining_shelf_life: 12,
        cost_price: COST_PRICE,
        current_price: CURRENT_PRICE
      });
    });

    it('初始状态：未销售时利润为0，动销率0%', async function () {
      const profitData = await calculateBatchProfit(testBatch.id);

      expect(profitData.totalSold).to.equal(0);
      expect(profitData.totalRevenue).to.equal(0);
      expect(profitData.totalCost).to.equal(0);
      expect(profitData.totalProfit).to.equal(0);
      expect(profitData.totalLossQty).to.equal(0);
      expect(profitData.totalLossAmount).to.equal(0);
      expect(parseFloat(profitData.turnoverRate)).to.equal(0);
    });

    it('销售100箱，单价290，利润=90*100=9000', async function () {
      const order = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 100,
        bid_price: 290
      });
      await importerReq.put(`/api/orders/${order.body.id}/confirm`);

      const profitData = await calculateBatchProfit(testBatch.id);

      expect(profitData.totalSold).to.equal(100);
      expect(profitData.totalRevenue).to.equal(290 * 100);
      expect(profitData.totalCost).to.equal(COST_PRICE * 100);
      expect(profitData.totalProfit).to.equal((290 - COST_PRICE) * 100);
      expect(parseFloat(profitData.turnoverRate)).to.equal(25);
    });

    it('再卖150箱，单价285，累计利润=9000+85*150=21750', async function () {
      const order = await stallBReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 150,
        bid_price: 285
      });
      await importerReq.put(`/api/orders/${order.body.id}/confirm`);

      const profitData = await calculateBatchProfit(testBatch.id);

      expect(profitData.totalSold).to.equal(250);
      expect(profitData.totalRevenue).to.equal(290 * 100 + 285 * 150);
      expect(profitData.totalCost).to.equal(COST_PRICE * 250);
      expect(profitData.totalProfit).to.equal((290 - 200) * 100 + (285 - 200) * 150);
      expect(parseFloat(profitData.turnoverRate)).to.equal(62.5);
    });

    it('剩余150箱临期，降价20%到224，卖80箱', async function () {
      await runSql(
        'UPDATE batches SET remaining_shelf_life = 3 WHERE id = ?',
        [testBatch.id]
      );
      await checkAndUpdateBatchStatus();

      const batch = await getSql('SELECT * FROM batches WHERE id = ?', [testBatch.id]);
      expect(batch.status).to.equal('clearance');
      expect(batch.current_price).to.equal(224);

      const order = await stallCReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 80,
        bid_price: 224
      });
      await importerReq.put(`/api/orders/${order.body.id}/confirm`);

      const profitData = await calculateBatchProfit(testBatch.id);
      expect(profitData.totalSold).to.equal(330);
      expect(profitData.totalProfit).to.equal(
        (290 - 200) * 100 + (285 - 200) * 150 + (224 - 200) * 80
      );
      expect(parseFloat(profitData.turnoverRate)).to.equal(82.5);
    });

    it('剩余70箱过期，记损耗70*200=14000，净利润=毛利-损耗', async function () {
      await runSql(
        'UPDATE batches SET remaining_shelf_life = 0 WHERE id = ?',
        [testBatch.id]
      );
      await checkAndUpdateBatchStatus();

      const profitData = await calculateBatchProfit(testBatch.id);

      expect(profitData.totalSold).to.equal(330);
      expect(profitData.totalLossQty).to.equal(70);
      expect(profitData.totalLossAmount).to.equal(70 * COST_PRICE);

      const grossProfit = (290 - 200) * 100 + (285 - 200) * 150 + (224 - 200) * 80;
      const netProfit = grossProfit - profitData.totalLossAmount;

      expect(profitData.totalProfit).to.equal(grossProfit);
      expect(netProfit).to.equal(grossProfit - 14000);
      expect(parseFloat(profitData.turnoverRate)).to.equal(82.5);
      expect(parseFloat(profitData.lossRate)).to.equal(17.5);
    });

    it('API返回的批次详情包含完整盈亏数据', async function () {
      const res = await importerReq.get(`/api/batches/${testBatch.id}`);
      expect(res.status).to.equal(200);

      const profitData = res.body.profitData;
      expect(profitData).to.have.property('transactions');
      expect(profitData).to.have.property('losses');
      expect(profitData.transactions.length).to.equal(3);
      expect(profitData.losses.length).to.equal(1);
    });
  });

  describe('2. 多品类动销率统计', function () {
    before(async function () {
      await createTestBatch(importer.id, {
        category: '山竹',
        origin: '泰国',
        total_quantity: 500,
        shelf_life_days: 20,
        remaining_shelf_life: 15,
        cost_price: 100,
        current_price: 150
      });

      await createTestBatch(importer.id, {
        category: '山竹',
        origin: '马来西亚',
        total_quantity: 300,
        shelf_life_days: 18,
        remaining_shelf_life: 12,
        cost_price: 110,
        current_price: 160
      });

      await createTestBatch(importer.id, {
        category: '车厘子',
        origin: '智利',
        total_quantity: 200,
        shelf_life_days: 25,
        remaining_shelf_life: 20,
        cost_price: 150,
        current_price: 200
      });
    });

    it('山竹品类卖400箱，车厘子卖100箱', async function () {
      const mangosteenBatches = await allSql(
        "SELECT * FROM batches WHERE category = '山竹' ORDER BY id ASC"
      );
      const cherryBatch = await getSql(
        "SELECT * FROM batches WHERE category = '车厘子'"
      );

      const order1 = await createTestOrder(stallA.id, mangosteenBatches[0].id, 250, 150);
      await importerReq.put(`/api/orders/${order1.id}/confirm`);

      const order2 = await createTestOrder(stallB.id, mangosteenBatches[1].id, 150, 160);
      await importerReq.put(`/api/orders/${order2.id}/confirm`);

      const order3 = await createTestOrder(stallC.id, cherryBatch.id, 100, 200);
      await importerReq.put(`/api/orders/${order3.id}/confirm`);
    });

    it('品类统计接口返回正确的动销率和利润', async function () {
      const res = await importerReq.get('/api/stats/categories');
      expect(res.status).to.equal(200);

      const categoryMap = {};
      res.body.forEach(c => { categoryMap[c.category] = c; });

      expect(categoryMap['榴莲']).to.exist;
      expect(categoryMap['山竹']).to.exist;
      expect(categoryMap['车厘子']).to.exist;

      const mangosteen = categoryMap['山竹'];
      expect(mangosteen.batch_count).to.equal(2);
      expect(mangosteen.total_quantity).to.equal(800);
      expect(mangosteen.sold_quantity).to.equal(400);
      expect(parseFloat(mangosteen.turnoverRate)).to.equal(50);

      const expectedMangosteenProfit = (150 - 100) * 250 + (160 - 110) * 150;
      expect(mangosteen.total_profit).to.equal(expectedMangosteenProfit);

      const cherry = categoryMap['车厘子'];
      expect(cherry.total_quantity).to.equal(200);
      expect(cherry.sold_quantity).to.equal(100);
      expect(parseFloat(cherry.turnoverRate)).to.equal(50);
      expect(cherry.total_profit).to.equal((200 - 150) * 100);
    });
  });

  describe('3. 概览统计数据一致性', function () {
    it('总览数据应与各批次明细汇总一致', async function () {
      const overviewRes = await importerReq.get('/api/stats/overview');
      expect(overviewRes.status).to.equal(200);
      const overview = overviewRes.body;

      const allBatches = await allSql(
        'SELECT b.* FROM batches b WHERE b.importer_id = ?',
        [importer.id]
      );

      let expectedTotalQty = 0;
      let expectedSoldQty = 0;

      for (const batch of allBatches) {
        expectedTotalQty += batch.total_quantity;
        const sold = await getBatchSoldQuantity(batch.id);
        expectedSoldQty += sold;
      }

      expect(parseFloat(overview.totalQuantity)).to.equal(expectedTotalQty);
      expect(parseFloat(overview.totalSold)).to.equal(expectedSoldQty);

      const allTx = await allSql(
        `SELECT t.* FROM transactions t
         JOIN batches b ON t.batch_id = b.id
         WHERE b.importer_id = ?`,
        [importer.id]
      );

      const expectedRevenue = allTx.reduce((sum, t) => sum + t.sell_price * t.quantity, 0);
      const expectedProfit = allTx.reduce((sum, t) => sum + t.profit, 0);

      expect(Math.abs(parseFloat(overview.totalRevenue) - expectedRevenue)).to.be.lessThan(0.01);
      expect(Math.abs(parseFloat(overview.totalProfit) - expectedProfit)).to.be.lessThan(0.01);

      const expectedTurnover = expectedTotalQty > 0
        ? ((expectedSoldQty / expectedTotalQty) * 100).toFixed(2)
        : '0.00';
      expect(overview.turnoverRate).to.equal(expectedTurnover);
    });

    it('损耗统计正确', async function () {
      const res = await importerReq.get('/api/stats/batches/loss');
      expect(res.status).to.equal(200);

      const lossBatches = res.body.filter(b => b.loss_quantity > 0);
      expect(lossBatches.length).to.be.greaterThan(0);

      const durianLoss = lossBatches.find(b => b.category === '榴莲');
      expect(durianLoss).to.exist;
      expect(durianLoss.loss_quantity).to.equal(70);
      expect(durianLoss.total_loss).to.equal(70 * 200);
      expect(parseFloat(durianLoss.lossRate)).to.equal(17.5);
    });

    it('毛利排行正确', async function () {
      const res = await importerReq.get('/api/stats/batches/profit');
      expect(res.status).to.equal(200);
      expect(res.body.length).to.be.greaterThan(0);

      const profitBatch = res.body.find(b => b.category === '山竹' && b.origin === '泰国');
      expect(profitBatch).to.exist;
      expect(profitBatch.total_profit).to.equal((150 - 100) * 250);
      expect(parseFloat(profitBatch.turnoverRate)).to.equal(50);

      const profitBatch2 = res.body.find(b => b.category === '山竹' && b.origin === '马来西亚');
      expect(profitBatch2).to.exist;
      expect(profitBatch2.total_profit).to.equal((160 - 110) * 150);
    });
  });

  describe('4. 拍卖批次盈亏核算', function () {
    let auctionBatch;

    before(async function () {
      auctionBatch = await createTestBatch(importer.id, {
        category: '蓝莓',
        origin: '秘鲁',
        total_quantity: 100,
        shelf_life_days: 14,
        remaining_shelf_life: 10,
        cost_price: 60,
        current_price: 100
      });

      await importerReq.post(`/api/auctions/batches/${auctionBatch.id}/start`).send({
        duration_minutes: 30,
        min_bid_price: 80
      });
    });

    it('多轮竞价后结算，利润按实际成交价计算', async function () {
      const bids = [
        { stall: stallA, qty: 40, price: 90, req: stallAReq },
        { stall: stallB, qty: 35, price: 95, req: stallBReq },
        { stall: stallC, qty: 30, price: 85, req: stallCReq }
      ];

      const bidPromises = bids.map(bid =>
        bid.req.post('/api/auctions/bid').send({
          batch_id: auctionBatch.id,
          quantity: bid.qty,
          bid_price: bid.price
        })
      );

      const results = await Promise.all(bidPromises);
      results.forEach(res => expect(res.status).to.equal(201));

      await importerReq.post(`/api/auctions/batches/${auctionBatch.id}/end`);
      const settleRes = await importerReq.post(`/api/auctions/batches/${auctionBatch.id}/settle`);

      const wonOrders = await allSql(
        "SELECT * FROM orders WHERE batch_id = ? AND status = 'won'",
        [auctionBatch.id]
      );

      for (const order of wonOrders) {
        await importerReq.put(`/api/auctions/orders/${order.id}/confirm-win`);
      }

      const profitData = await calculateBatchProfit(auctionBatch.id);
      const totalWonQty = wonOrders.reduce((sum, o) => sum + o.quantity, 0);
      expect(profitData.totalSold).to.equal(totalWonQty);
      expect(parseFloat(profitData.turnoverRate)).to.equal(totalWonQty);

      const expectedProfit = wonOrders.reduce((sum, o) => sum + (o.bid_price - 60) * o.quantity, 0);
      expect(profitData.totalProfit).to.equal(expectedProfit);
    });

    it('拍卖成交率统计正确', async function () {
      const res = await importerReq.get('/api/stats/auction/fulfillment');
      expect(res.status).to.equal(200);

      const auction = res.body.list.find(a => a.id === auctionBatch.id);
      expect(auction).to.exist;
      expect(auction.sold_quantity).to.be.greaterThan(0);
      expect(auction.total_revenue).to.be.greaterThan(0);
      expect(auction.total_profit).to.be.greaterThan(0);

      expect(res.body.summary.totalAuctions).to.equal(1);
      expect(res.body.summary.totalSoldQuantity).to.equal(auction.sold_quantity);
    });
  });

  describe('5. 部分销售部分损耗的批次', function () {
    it('批次卖掉一半，过期一半，盈亏正确', async function () {
      const batch = await createTestBatch(importer.id, {
        category: '草莓',
        origin: '日本',
        total_quantity: 100,
        shelf_life_days: 7,
        remaining_shelf_life: 4,
        cost_price: 150,
        current_price: 250
      });

      const order = await stallAReq.post('/api/orders').send({
        batch_id: batch.id,
        quantity: 50,
        bid_price: 250
      });
      await importerReq.put(`/api/orders/${order.body.id}/confirm`);

      await runSql(
        'UPDATE batches SET remaining_shelf_life = 0 WHERE id = ?',
        [batch.id]
      );
      await checkAndUpdateBatchStatus();

      const profitData = await calculateBatchProfit(batch.id);

      expect(profitData.totalSold).to.equal(50);
      expect(profitData.totalLossQty).to.equal(50);
      expect(profitData.totalProfit).to.equal((250 - 150) * 50);
      expect(profitData.totalLossAmount).to.equal(50 * 150);

      const netProfit = profitData.totalProfit - profitData.totalLossAmount;
      expect(netProfit).to.equal(5000 - 7500);

      expect(parseFloat(profitData.turnoverRate)).to.equal(50);
      expect(parseFloat(profitData.lossRate)).to.equal(50);
    });
  });
});

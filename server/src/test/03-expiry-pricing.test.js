import { expect } from 'chai';
import {
  initTestDb,
  cleanupTestDb,
  createTestUser,
  createTestBatch,
  authRequest,
  getBatchRemaining,
  getTransactionsForBatch,
  getLossesForBatch,
  getSql,
  runSql
} from './helpers.js';
import createTestApp from './testApp.js';
import { checkAndUpdateBatchStatus, calculateBatchProfit } from '../utils/batchStatus.js';

const TEST_ID = 'expirypricing';

describe('Expiry & Pricing: 临期自动降价→过期记损耗', function () {
  let app;
  let importer, stallA, stallB;
  let importerReq, stallAReq, stallBReq;

  before(async function () {
    this.timeout(10000);
    await initTestDb(TEST_ID);
    app = createTestApp();

    importer = await createTestUser('importer', 'test_importer_03', '临期测试进口商');
    stallA = await createTestUser('stall', 'test_stall_exp_a', '临期测试档口A', 90);
    stallB = await createTestUser('stall', 'test_stall_exp_b', '临期测试档口B', 85);

    importerReq = authRequest(app, importer.token);
    stallAReq = authRequest(app, stallA.token);
    stallBReq = authRequest(app, stallB.token);
  });

  after(async function () {
    await cleanupTestDb(TEST_ID);
  });

  describe('1. 剩余保鲜期>3天时正常销售', function () {
    let testBatch;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '榴莲',
        origin: '马来西亚',
        total_quantity: 300,
        shelf_life_days: 10,
        remaining_shelf_life: 5,
        cost_price: 320,
        current_price: 380
      });
    });

    it('批次状态应为selling，价格为原价', async function () {
      expect(testBatch.status).to.equal('selling');
      expect(testBatch.current_price).to.equal(380);
      expect(testBatch.remaining_shelf_life).to.equal(5);
    });

    it('档口下单按原价成交', async function () {
      const res = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 50,
        bid_price: 380
      });

      expect(res.status).to.equal(201);
      expect(res.body.bid_price).to.equal(380);

      const confirmRes = await importerReq.put(`/api/orders/${res.body.id}/confirm`);
      expect(confirmRes.status).to.equal(200);
      expect(confirmRes.body.status).to.equal('confirmed');

      const transactions = await getTransactionsForBatch(testBatch.id);
      expect(transactions[0].profit).to.equal((380 - 320) * 50);
    });
  });

  describe('2. 剩余保鲜期=3天时触发临期自动降价20%', function () {
    let testBatch;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '山竹',
        origin: '泰国',
        total_quantity: 200,
        shelf_life_days: 15,
        remaining_shelf_life: 4,
        cost_price: 120,
        current_price: 160
      });
    });

    it('先确认状态为selling，价格160', async function () {
      expect(testBatch.status).to.equal('selling');
      expect(testBatch.current_price).to.equal(160);
    });

    it('剩余保鲜期降到3天，应自动转为clearance，价格降20%为128', async function () {
      await runSql(
        'UPDATE batches SET remaining_shelf_life = 3 WHERE id = ?',
        [testBatch.id]
      );

      await checkAndUpdateBatchStatus();

      const updated = await getSql('SELECT * FROM batches WHERE id = ?', [testBatch.id]);
      expect(updated.status).to.equal('clearance');
      expect(updated.current_price).to.equal(128);
      expect(updated.remaining_quantity).to.equal(200);
    });

    it('临期降价后，档口按新价格128出价', async function () {
      const res = await stallBReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 80,
        bid_price: 128
      });

      expect(res.status).to.equal(201);
      expect(res.body.bid_price).to.equal(128);

      const confirmRes = await importerReq.put(`/api/orders/${res.body.id}/confirm`);
      expect(confirmRes.status).to.equal(200);

      const transactions = await getTransactionsForBatch(testBatch.id);
      const lastTx = transactions[transactions.length - 1];
      expect(lastTx.profit).to.equal((128 - 120) * 80);

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(120);
    });

    it('出价低于清仓价应被拒绝', async function () {
      const res = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 10,
        bid_price: 120
      });

      expect(res.status).to.equal(201);

      const rejectRes = await importerReq.put(`/api/orders/${res.body.id}/reject`).send({
        rejection_reason: '出价低于清仓价'
      });

      expect(rejectRes.status).to.equal(200);
      expect(rejectRes.body.status).to.equal('rejected');
      expect(rejectRes.body.rejection_reason).to.equal('出价低于清仓价');
    });
  });

  describe('3. 剩余保鲜期=0天时触发过期，记损耗', function () {
    let testBatch;
    const TOTAL_QTY = 100;
    const COST_PRICE = 200;

    before(async function () {
      testBatch = await createTestBatch(importer.id, {
        category: '草莓',
        origin: '韩国',
        total_quantity: TOTAL_QTY,
        shelf_life_days: 7,
        remaining_shelf_life: 2,
        cost_price: COST_PRICE,
        current_price: 280
      });
    });

    it('先卖掉30箱', async function () {
      const order = await stallAReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 30,
        bid_price: 280
      });

      await importerReq.put(`/api/orders/${order.body.id}/confirm`);

      const remaining = await getBatchRemaining(testBatch.id);
      expect(remaining).to.equal(70);
    });

    it('剩余保鲜期降到0，应自动转为expired，剩余70箱记损耗', async function () {
      await runSql(
        'UPDATE batches SET remaining_shelf_life = 0 WHERE id = ?',
        [testBatch.id]
      );

      await checkAndUpdateBatchStatus();

      const updated = await getSql('SELECT * FROM batches WHERE id = ?', [testBatch.id]);
      expect(updated.status).to.equal('expired');
      expect(updated.is_on_sale).to.equal(1);

      const losses = await getLossesForBatch(testBatch.id);
      expect(losses.length).to.equal(1);
      expect(losses[0].quantity).to.equal(70);
      expect(losses[0].reason).to.equal('过期损耗');
      expect(losses[0].loss_amount).to.equal(70 * COST_PRICE);
    });

    it('过期批次不能再下单', async function () {
      const res = await stallBReq.post('/api/orders').send({
        batch_id: testBatch.id,
        quantity: 10,
        bid_price: 250
      });

      expect(res.status).to.equal(404);
      expect(res.body.error).to.include('不存在或已下架');
    });

    it('批次盈亏计算正确：已售利润 - 过期损耗', async function () {
      const profitData = await calculateBatchProfit(testBatch.id);

      expect(profitData.totalSold).to.equal(30);
      expect(profitData.totalRevenue).to.equal(280 * 30);
      expect(profitData.totalCost).to.equal(200 * 30);
      expect(profitData.totalProfit).to.equal((280 - 200) * 30);
      expect(profitData.totalLossQty).to.equal(70);
      expect(profitData.totalLossAmount).to.equal(70 * 200);

      const netProfit = profitData.totalProfit - profitData.totalLossAmount;
      expect(netProfit).to.equal(2400 - 14000);

      const turnoverRate = parseFloat(profitData.turnoverRate);
      expect(turnoverRate).to.equal(30);

      const lossRate = parseFloat(profitData.lossRate);
      expect(lossRate).to.equal(70);
    });
  });

  describe('4. 剩余保鲜期刚好踩临期线（边界值测试）', function () {
    it('remaining_shelf_life=4 → 不降价', async function () {
      const batch = await createTestBatch(importer.id, {
        category: '蓝莓',
        origin: '智利',
        total_quantity: 100,
        shelf_life_days: 14,
        remaining_shelf_life: 4,
        cost_price: 80,
        current_price: 120
      });

      expect(batch.status).to.equal('selling');
      expect(batch.current_price).to.equal(120);
    });

    it('remaining_shelf_life=3 → 自动降价20%', async function () {
      const batch = await createTestBatch(importer.id, {
        category: '蓝莓',
        origin: '秘鲁',
        total_quantity: 100,
        shelf_life_days: 14,
        remaining_shelf_life: 3,
        cost_price: 80,
        current_price: 120
      });

      expect(batch.status).to.equal('clearance');
      expect(batch.current_price).to.equal(96);
    });

    it('remaining_shelf_life=1 → 已在clearance，价格维持96', async function () {
      const batch = await createTestBatch(importer.id, {
        category: '树莓',
        origin: '美国',
        total_quantity: 100,
        shelf_life_days: 10,
        remaining_shelf_life: 1,
        cost_price: 90,
        current_price: 150
      });

      expect(batch.status).to.equal('clearance');
      expect(batch.current_price).to.equal(120);

      await checkAndUpdateBatchStatus();

      const updated = await getSql('SELECT * FROM batches WHERE id = ?', [batch.id]);
      expect(updated.status).to.equal('clearance');
      expect(updated.current_price).to.equal(120);
    });

    it('remaining_shelf_life=0 → 直接expired', async function () {
      const batch = await createTestBatch(importer.id, {
        category: '桑葚',
        origin: '中国台湾',
        total_quantity: 50,
        shelf_life_days: 5,
        remaining_shelf_life: 1,
        cost_price: 50,
        current_price: 100
      });

      expect(batch.status).to.equal('clearance');

      await runSql(
        'UPDATE batches SET remaining_shelf_life = 0 WHERE id = ?',
        [batch.id]
      );
      await checkAndUpdateBatchStatus();

      const updated = await getSql('SELECT * FROM batches WHERE id = ?', [batch.id]);
      expect(updated.status).to.equal('expired');

      const losses = await getLossesForBatch(batch.id);
      expect(losses.length).to.equal(1);
      expect(losses[0].loss_amount).to.equal(50 * 50);
    });
  });

  describe('5. 清仓批次售罄后状态正确', function () {
    it('清仓批次卖完后应转为sold_out', async function () {
      const batch = await createTestBatch(importer.id, {
        category: '猕猴桃',
        origin: '新西兰',
        total_quantity: 50,
        shelf_life_days: 10,
        remaining_shelf_life: 2,
        cost_price: 40,
        current_price: 60
      });

      expect(batch.status).to.equal('clearance');
      expect(batch.current_price).to.equal(48);

      const order = await stallAReq.post('/api/orders').send({
        batch_id: batch.id,
        quantity: 50,
        bid_price: 48
      });

      await importerReq.put(`/api/orders/${order.body.id}/confirm`);

      await checkAndUpdateBatchStatus();

      const updated = await getSql('SELECT * FROM batches WHERE id = ?', [batch.id]);
      expect(updated.status).to.equal('sold_out');
      expect(updated.remaining_quantity).to.equal(0);
    });
  });
});

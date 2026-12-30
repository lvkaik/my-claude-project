/* ==========================================================================
   Mock 数据（全站唯一数据源）
   --------------------------------------------------------------------------
   原型阶段不接 IndexedDB，所有页面都从这里读数据，因此**不会出现页面间数字
   打架**。金额一律经 JZ.money.decimalToCents 存成整数「分」（PRD §7），
   展示时才格式化。

   数据口径（today 固定为 2026-12-30，与页面文案一致）：
     2026-12  支出 ¥6,210.00 / 收入 ¥12,800.00 / 结余 ¥6,590.00
     2026-11  支出 ¥5,760.00 / 收入 ¥12,000.00
     2026-10  支出 ¥6,100.00 / 收入 ¥12,000.00
   分类合计与月度合计是否一致，可用 README「数据自检」里的脚本校验。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var cents = JZ.money.decimalToCents;

  /* 固定的「今天」：静态 mock 不随真实日期漂移 */
  var TODAY = '2026-12-30';

  /* ------------------------------------------------------------ 分类 */
  /* PRD §6.3.2：支出 11 个 + 收入 5 个预设分类；token 对应 tokens.css 的 --cat-* */
  var CATEGORIES = [
    { id: 'exp_food',          name: '餐饮', type: 'expense', icon: '🍜', token: 'food',          order: 1 },
    { id: 'exp_shopping',      name: '购物', type: 'expense', icon: '🛒', token: 'shopping',      order: 2 },
    { id: 'exp_transport',     name: '交通', type: 'expense', icon: '🚇', token: 'transport',     order: 3 },
    { id: 'exp_housing',       name: '居住', type: 'expense', icon: '🏠', token: 'housing',       order: 4 },
    { id: 'exp_entertainment', name: '娱乐', type: 'expense', icon: '🎮', token: 'entertainment', order: 5 },
    { id: 'exp_medical',       name: '医疗', type: 'expense', icon: '💊', token: 'medical',       order: 6 },
    { id: 'exp_education',     name: '教育', type: 'expense', icon: '📚', token: 'education',     order: 7 },
    { id: 'exp_social',        name: '人情', type: 'expense', icon: '🎁', token: 'social',        order: 8 },
    { id: 'exp_pet',           name: '宠物', type: 'expense', icon: '🐾', token: 'pet',           order: 9 },
    { id: 'exp_travel',        name: '旅行', type: 'expense', icon: '✈️', token: 'travel',        order: 10 },
    { id: 'exp_other',         name: '其他', type: 'expense', icon: '➕', token: 'other',         order: 11, isFallback: true },

    { id: 'inc_salary',        name: '工资', type: 'income',  icon: '💰', token: 'salary',        order: 1 },
    { id: 'inc_bonus',         name: '奖金', type: 'income',  icon: '🏆', token: 'bonus',         order: 2 },
    { id: 'inc_parttime',      name: '兼职', type: 'income',  icon: '💼', token: 'parttime',      order: 3 },
    { id: 'inc_investment',    name: '投资', type: 'income',  icon: '📈', token: 'investment',    order: 4 },
    { id: 'inc_other',         name: '其他', type: 'income',  icon: '➕', token: 'other-income',  order: 5, isFallback: true }
  ].map(function (c) {
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      icon: c.icon,
      token: c.token,
      order: c.order,
      archived: false,
      isPreset: true,
      isFallback: !!c.isFallback
    };
  });

  var CATEGORY_MAP = {};
  CATEGORIES.forEach(function (c) { CATEGORY_MAP[c.id] = c; });

  /* ------------------------------------------------------------ 支付方式 */
  /* PRD §6.7：预设 5 种；MVP 中仅作标签，不参与余额计算 */
  var PAYMENT_METHODS = [
    { id: 'pm_wechat', name: '微信支付', icon: '💬', order: 1 },
    { id: 'pm_alipay', name: '支付宝',   icon: '💠', order: 2 },
    { id: 'pm_bank',   name: '银行卡',   icon: '🏦', order: 3 },
    { id: 'pm_credit', name: '信用卡',   icon: '💳', order: 4 },
    { id: 'pm_cash',   name: '现金',     icon: '💵', order: 5 }
  ].map(function (p) {
    return { id: p.id, name: p.name, icon: p.icon, order: p.order, archived: false };
  });

  var PAYMENT_METHOD_MAP = {};
  PAYMENT_METHODS.forEach(function (p) { PAYMENT_METHOD_MAP[p.id] = p; });

  /* ------------------------------------------------------------ 账单 */
  /* 每行：[日期, 类型, 分类, 支付方式, 备注, 金额(元), 时间] */
  var RAW_TRANSACTIONS = [
    /* ---------- 2026-12：支出 ¥6,210.00 / 收入 ¥12,800.00 ---------- */
    ['2026-12-30', 'expense', 'exp_food',          'pm_wechat', '午餐 · 轻食沙拉',     '32.00',   '12:15'],
    ['2026-12-30', 'expense', 'exp_transport',     'pm_alipay', '早晚地铁通勤',       '12.00',   '08:42'],
    ['2026-12-30', 'expense', 'exp_food',          'pm_wechat', '瑞幸生椰拿铁',       '24.00',   '15:30'],
    ['2026-12-29', 'income',  'inc_salary',        'pm_bank',   '12月薪资发放',       '12000.00', '10:05'],
    ['2026-12-29', 'expense', 'exp_shopping',      'pm_alipay', '盒马生鲜水果与日用品', '142.50', '19:20'],
    ['2026-12-28', 'expense', 'exp_entertainment', 'pm_wechat', '晚场电影票两张',     '89.00',   '21:40'],
    ['2026-12-28', 'expense', 'exp_food',          'pm_wechat', '冬至饺子聚餐',       '168.00',  '18:55'],
    ['2026-12-26', 'expense', 'exp_medical',       'pm_wechat', '感冒药与维生素',     '168.00',  '16:10'],
    ['2026-12-25', 'expense', 'exp_social',        'pm_credit', '圣诞礼物',           '200.00',  '20:30'],
    ['2026-12-24', 'expense', 'exp_food',          'pm_credit', '平安夜晚餐',         '468.00',  '19:45'],
    ['2026-12-22', 'expense', 'exp_transport',     'pm_alipay', '打车加班回家',       '46.00',   '23:12'],
    ['2026-12-20', 'expense', 'exp_entertainment', 'pm_alipay', '游戏季票',           '231.00',  '14:05'],
    ['2026-12-18', 'expense', 'exp_shopping',      'pm_credit', '冬季外套',           '599.00',  '17:38'],
    ['2026-12-15', 'expense', 'exp_food',          'pm_wechat', '精品咖啡豆礼盒',     '248.00',  '11:20'],
    ['2026-12-14', 'expense', 'exp_transport',     'pm_alipay', '打车去机场',         '68.00',   '06:30'],
    ['2026-12-12', 'expense', 'exp_housing',       'pm_bank',   '物业费',             '180.00',  '09:00'],
    ['2026-12-12', 'income',  'inc_parttime',      'pm_alipay', '设计稿外包报酬',     '800.00',  '15:00'],
    ['2026-12-10', 'expense', 'exp_food',          'pm_credit', '部门团建聚餐',       '346.50',  '19:10'],
    ['2026-12-08', 'expense', 'exp_shopping',      'pm_alipay', '机械键盘',           '700.00',  '21:05'],
    ['2026-12-06', 'expense', 'exp_transport',     'pm_wechat', '商场停车费',         '88.00',   '16:45'],
    ['2026-12-05', 'expense', 'exp_transport',     'pm_wechat', '通勤月卡充值',       '180.00',  '08:20'],
    ['2026-12-03', 'expense', 'exp_housing',       'pm_bank',   '水电燃气费',         '220.00',  '10:30'],
    ['2026-12-01', 'expense', 'exp_housing',       'pm_bank',   '房租',               '2000.00', '09:15'],

    /* ---------- 2026-11：支出 ¥5,760.00 / 收入 ¥12,000.00 ---------- */
    ['2026-11-30', 'expense', 'exp_food',          'pm_wechat', '午餐 · 牛肉面',      '38.00',   '12:20'],
    ['2026-11-30', 'expense', 'exp_transport',     'pm_alipay', '地铁通勤',           '12.00',   '08:35'],
    ['2026-11-29', 'expense', 'exp_shopping',      'pm_alipay', '超市采购',           '215.00',  '18:40'],
    ['2026-11-28', 'income',  'inc_salary',        'pm_bank',   '11月薪资发放',       '12000.00', '10:02'],
    ['2026-11-27', 'expense', 'exp_food',          'pm_wechat', '晚餐 · 烧烤',        '168.00',  '20:15'],
    ['2026-11-25', 'expense', 'exp_entertainment', 'pm_wechat', '演唱会门票',         '380.00',  '13:00'],
    ['2026-11-23', 'expense', 'exp_transport',     'pm_alipay', '打车回家',           '46.00',   '22:40'],
    ['2026-11-22', 'expense', 'exp_food',          'pm_credit', '火锅聚餐',           '468.00',  '19:00'],
    ['2026-11-21', 'expense', 'exp_shopping',      'pm_credit', '双十一羽绒服',       '599.00',  '00:35'],
    ['2026-11-19', 'expense', 'exp_food',          'pm_credit', '朋友聚餐',           '298.00',  '19:30'],
    ['2026-11-16', 'expense', 'exp_education',     'pm_alipay', '线上课程',           '280.00',  '21:10'],
    ['2026-11-14', 'expense', 'exp_food',          'pm_wechat', '咖啡豆',             '148.00',  '10:45'],
    ['2026-11-12', 'expense', 'exp_housing',       'pm_bank',   '物业费',             '180.00',  '09:00'],
    ['2026-11-10', 'expense', 'exp_transport',     'pm_wechat', '通勤月卡充值',       '180.00',  '08:20'],
    ['2026-11-09', 'expense', 'exp_food',          'pm_wechat', '工作餐',             '168.00',  '12:30'],
    ['2026-11-08', 'expense', 'exp_shopping',      'pm_alipay', '日用品',             '146.00',  '17:20'],
    ['2026-11-05', 'expense', 'exp_housing',       'pm_bank',   '水电燃气费',         '220.00',  '10:30'],
    ['2026-11-03', 'expense', 'exp_transport',     'pm_credit', '加油',               '182.00',  '18:05'],
    ['2026-11-01', 'expense', 'exp_housing',       'pm_bank',   '房租',               '2000.00', '09:15'],
    ['2026-11-01', 'expense', 'exp_food',          'pm_wechat', '午餐 · 轻食',        '32.00',   '12:10'],

    /* ---------- 2026-10：支出 ¥6,100.00 / 收入 ¥12,000.00 ---------- */
    ['2026-10-31', 'expense', 'exp_food',          'pm_wechat', '午餐 · 三明治',      '42.00',   '12:25'],
    ['2026-10-30', 'expense', 'exp_transport',     'pm_alipay', '地铁通勤',           '12.00',   '08:40'],
    ['2026-10-29', 'income',  'inc_salary',        'pm_bank',   '10月薪资发放',       '12000.00', '10:08'],
    ['2026-10-28', 'expense', 'exp_food',          'pm_wechat', '晚餐 · 日料',        '268.00',  '19:20'],
    ['2026-10-26', 'expense', 'exp_shopping',      'pm_alipay', '秋季衬衫',           '399.00',  '15:50'],
    ['2026-10-24', 'expense', 'exp_entertainment', 'pm_wechat', '展览门票',           '450.00',  '14:00'],
    ['2026-10-22', 'expense', 'exp_food',          'pm_credit', '生日聚餐',           '398.00',  '19:35'],
    ['2026-10-20', 'expense', 'exp_transport',     'pm_alipay', '打车',               '58.00',   '22:15'],
    ['2026-10-18', 'expense', 'exp_social',        'pm_wechat', '同事结婚红包',       '550.00',  '11:00'],
    ['2026-10-16', 'expense', 'exp_food',          'pm_wechat', '咖啡与甜点',         '98.00',   '15:40'],
    ['2026-10-14', 'expense', 'exp_shopping',      'pm_credit', '蓝牙耳机',           '421.00',  '20:25'],
    ['2026-10-12', 'expense', 'exp_housing',       'pm_bank',   '物业费',             '180.00',  '09:00'],
    ['2026-10-10', 'expense', 'exp_transport',     'pm_wechat', '通勤月卡充值',       '180.00',  '08:20'],
    ['2026-10-08', 'expense', 'exp_food',          'pm_wechat', '工作餐',             '286.00',  '12:30'],
    ['2026-10-06', 'expense', 'exp_food',          'pm_alipay', '家庭聚餐',           '388.00',  '18:45'],
    ['2026-10-05', 'expense', 'exp_housing',       'pm_bank',   '水电燃气费',         '220.00',  '10:30'],
    ['2026-10-03', 'expense', 'exp_transport',     'pm_credit', '加油',               '150.00',  '17:55'],
    ['2026-10-01', 'expense', 'exp_housing',       'pm_bank',   '房租',               '2000.00', '09:15']
  ];

  /** 把可读的原始行转成 PRD §7.1 的 Transaction 结构 */
  var TRANSACTIONS = RAW_TRANSACTIONS.map(function (row, index) {
    var dateStr = row[0];
    var time = row[6].split(':');
    var d = JZ.date.parse(dateStr);
    var stamp = new Date(d.y, d.m - 1, d.d, +time[0], +time[1]).getTime();

    return {
      id: 'tx_' + (index + 1),
      type: row[1],
      amount: cents(row[5]),           // 整数「分」
      categoryId: row[2],
      date: dateStr,                   // 本地日期，不带时区
      paymentMethodId: row[3],
      note: row[4],
      createdAt: stamp,                // UTC 毫秒时间戳
      updatedAt: stamp
    };
  });

  /* ------------------------------------------------------------ 预算 */
  /* PRD §7.3：(period, categoryId) 唯一；categoryId 为 null 表示月度总预算。
     FR-04.10：新月份自动沿用上月金额，因此三个月都写同一组。 */
  var BUDGET_AMOUNT = '8000.00';
  var CATEGORY_BUDGETS = [
    ['exp_housing',       '2500.00'],
    ['exp_food',          '1500.00'],
    ['exp_shopping',      '1400.00'],
    ['exp_entertainment', '600.00'],
    ['exp_transport',     '500.00']
  ];

  var BUDGETS = [];
  ['2026-10', '2026-11', '2026-12'].forEach(function (period) {
    var stamp = new Date(+period.slice(0, 4), +period.slice(5, 7) - 1, 1).getTime();
    BUDGETS.push({
      id: 'bdg_total_' + period,
      period: period,
      categoryId: null,
      amount: cents(BUDGET_AMOUNT),
      createdAt: stamp,
      updatedAt: stamp
    });
    CATEGORY_BUDGETS.forEach(function (pair) {
      BUDGETS.push({
        id: 'bdg_' + period + '_' + pair[0],
        period: period,
        categoryId: pair[0],
        amount: cents(pair[1]),
        createdAt: stamp,
        updatedAt: stamp
      });
    });
  });

  /* ------------------------------------------------------------ 设置 */
  /* PRD §7.5 Settings 单例 */
  var SETTINGS = {
    currencySymbol: '¥',
    theme: 'system',
    lastBackupAt: new Date(2026, 11, 23, 15, 30).getTime(),
    backupRemindDismissedAt: null,
    onboarded: true,
    lastUsedCategoryId: 'exp_food',
    lastUsedIncomeCategoryId: 'inc_salary',
    lastUsedPaymentMethodId: 'pm_wechat',
    budgetAlertShownPeriod: null,
    anonymousStatsEnabled: false
  };

  JZ.mock = {
    today: TODAY,
    schemaVersion: 1,
    categories: CATEGORIES,
    categoryMap: CATEGORY_MAP,
    paymentMethods: PAYMENT_METHODS,
    paymentMethodMap: PAYMENT_METHOD_MAP,
    transactions: TRANSACTIONS,
    budgets: BUDGETS,
    settings: SETTINGS
  };
})(window.JZ = window.JZ || {});

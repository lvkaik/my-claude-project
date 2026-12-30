/* ==========================================================================
   统计（Stats）
   --------------------------------------------------------------------------
   全部是「交易数组 → 聚合结果」的纯函数，不触碰 DOM，方便单测与复用。
   明细、报表、预算三页共用同一套口径，避免出现「首页说 3,286、报表说 3,482」
   这类页面间数据打架。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var money = JZ.money;
  var date = JZ.date;

  /* ------------------------------------------------------------ 筛选 */

  function inRange(transactions, start, end) {
    return transactions.filter(function (t) {
      return t.date >= start && t.date <= end;
    });
  }

  function inPeriod(transactions, period) {
    var range = date.monthRange(period);
    return inRange(transactions, range.start, range.end);
  }

  /**
   * 「本月至今」区间：未结束的月份只算到今天，已结束的月份算整月。
   * 环比与日均支出都以此为口径（PRD FR-05.2 / FR-05.4）。
   */
  function currentRange(period, today) {
    var range = date.monthRange(period);
    if (today < range.start) return { start: range.start, end: range.start, empty: true };
    if (today > range.end) return { start: range.start, end: range.end };
    return { start: range.start, end: today };
  }

  function ofType(transactions, type) {
    return transactions.filter(function (t) { return t.type === type; });
  }

  /* ------------------------------------------------------------ 月度概览 */

  /** 支出 / 收入 / 结余 / 笔数（PRD FR-05.1） */
  function summary(transactions) {
    var expense = money.sum(ofType(transactions, 'expense'));
    var income = money.sum(ofType(transactions, 'income'));
    return {
      expense: expense,
      income: income,
      balance: income - expense,
      expenseCount: ofType(transactions, 'expense').length,
      incomeCount: ofType(transactions, 'income').length,
      count: transactions.length
    };
  }

  /** 日均支出 = 支出合计 ÷ 当月已过天数，不整月按 30 算（PRD FR-05.2） */
  function dailyAverage(transactions, period, today) {
    var days = date.elapsedDays(period, today);
    if (!days) return 0;
    return Math.round(money.sum(ofType(transactions, 'expense')) / days);
  }

  /* ------------------------------------------------------------ 环比 */

  /**
   * 与上月同期对比（PRD FR-05.3 / FR-05.4）。
   * 上月同期为 0 时 delta 返回 null，界面显示「—」而不是 ∞。
   */
  function compareWithPrev(transactions, period, today) {
    var cur = currentRange(period, today);
    var prev = date.prevSameRange(period, today);

    var curSummary = summary(inRange(transactions, cur.start, cur.end));
    var prevSummary = summary(inRange(transactions, prev.start, prev.end));

    function delta(current, previous) {
      if (!previous) return null;
      return money.percent(current - previous, previous);
    }

    return {
      currentRange: cur,
      prevRange: prev,
      expense: {
        current: curSummary.expense,
        previous: prevSummary.expense,
        delta: delta(curSummary.expense, prevSummary.expense)
      },
      income: {
        current: curSummary.income,
        previous: prevSummary.income,
        delta: delta(curSummary.income, prevSummary.income)
      }
    };
  }

  /* ------------------------------------------------------------ 分类占比 */

  /**
   * 按分类聚合，默认金额降序（PRD FR-05.7）。
   * @param {Array} transactions 已按区间筛好的交易
   * @param {Object} categoryMap id → 分类对象
   * @param {{type?:'expense'|'income', mergeSmall?:boolean}} [opts]
   *        mergeSmall：分类数 > 8 时把占比 < 2% 的合并为「其他」（FR-05.10）
   */
  function byCategory(transactions, categoryMap, opts) {
    var o = opts || {};
    var list = o.type ? ofType(transactions, o.type) : transactions;
    var total = money.sum(list);

    var buckets = {};
    list.forEach(function (t) {
      buckets[t.categoryId] = (buckets[t.categoryId] || 0) + t.amount;
    });

    var entries = Object.keys(buckets).map(function (id) {
      return {
        categoryId: id,
        category: categoryMap[id] || null,
        amount: buckets[id],
        percent: money.percent(buckets[id], total)
      };
    }).sort(function (a, b) { return b.amount - a.amount; });

    if (o.mergeSmall && entries.length > 8) {
      var mergedAmount = 0;
      var mergedIds = [];
      entries = entries.filter(function (e) {
        if (e.percent < 2) {
          mergedAmount += e.amount;
          mergedIds.push(e.categoryId);
          return false;
        }
        return true;
      });
      if (mergedAmount > 0) {
        entries.push({
          categoryId: '__merged__',
          category: { id: '__merged__', name: '其他', icon: '➕', token: 'other', type: o.type },
          amount: mergedAmount,
          percent: money.percent(mergedAmount, total),
          mergedFrom: mergedIds
        });
      }
    }

    return { total: total, entries: entries };
  }

  /* ------------------------------------------------------------ 每日趋势 */

  /** 当月 1 日到月末逐日金额，未记账日期为 0（PRD FR-05.13） */
  function dailySeries(transactions, period, type) {
    var list = type ? ofType(transactions, type) : transactions;
    var days = date.daysInMonth(period);
    var series = [];
    var index = {};

    for (var d = 1; d <= days; d++) {
      var dateStr = period + '-' + date.pad2(d);
      index[dateStr] = series.length;
      series.push({ day: d, date: dateStr, amount: 0 });
    }
    list.forEach(function (t) {
      var i = index[t.date];
      if (i !== undefined) series[i].amount += t.amount;
    });
    return series;
  }

  /* ------------------------------------------------------------ TOP N */

  /** 金额最大的 N 笔（PRD FR-05.18） */
  function top(transactions, n, type) {
    var list = type ? ofType(transactions, type) : transactions;
    return list.slice().sort(function (a, b) { return b.amount - a.amount; }).slice(0, n);
  }

  /* ------------------------------------------------------------ 按日分组 */

  /**
   * 账单列表用：按日期倒序分组，组内按创建时间倒序（PRD FR-02.1 / FR-02.2）。
   * 每组带当日支出 / 收入合计。
   */
  function groupByDay(transactions) {
    var sorted = transactions.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return b.createdAt - a.createdAt;
    });

    var groups = [];
    var current = null;
    sorted.forEach(function (t) {
      if (!current || current.date !== t.date) {
        current = { date: t.date, items: [], expense: 0, income: 0 };
        groups.push(current);
      }
      current.items.push(t);
      if (t.type === 'expense') current.expense += t.amount;
      else current.income += t.amount;
    });
    return groups;
  }

  /* ------------------------------------------------------------ 记账习惯 */

  /** 连续记账天数：从 today 往回数，连续有记账的天数（PRD §9.2 本地统计） */
  function streak(transactions, today) {
    var days = {};
    transactions.forEach(function (t) { days[t.date] = true; });

    var count = 0;
    var cursor = today;
    while (days[cursor]) {
      count++;
      cursor = date.addDays(cursor, -1);
    }
    return count;
  }

  /** 累计记账天数（去重后的日期数） */
  function activeDays(transactions) {
    var days = {};
    transactions.forEach(function (t) { days[t.date] = true; });
    return Object.keys(days).length;
  }

  /* ------------------------------------------------------------ 预算 */

  /**
   * 预算状态三档（PRD FR-04.3）：
   * < 80% 正常 / 80%~100% 接近超支 / > 100% 已超支。
   */
  function budgetState(percent) {
    if (percent > 100) return 'over';
    if (percent >= 80) return 'warning';
    return 'normal';
  }

  /**
   * 月度预算进度（PRD FR-04.1 / FR-04.2 / FR-04.4）。
   * @param {{amount:number, spent:number, period:string, today:string}} input
   */
  function budgetProgress(input) {
    var budget = input.amount;
    var spent = input.spent;
    var percent = money.percent(spent, budget);
    var state = budgetState(percent);
    var remaining = budget - spent;
    var days = date.daysRemaining(input.period, input.today);
    var over = remaining < 0 ? -remaining : 0;

    return {
      budget: budget,
      spent: spent,
      percent: percent,
      state: state,
      remaining: remaining,
      over: over,
      daysRemaining: days,
      // 超支时日均可用无意义，界面改为显示超支金额（FR-04.4）
      dailyAllowance: state === 'over' || !days ? 0 : Math.round(remaining / days)
    };
  }

  /** 按分类聚合出各分类的预算进度，分类预算卡片用 */
  function categoryBudgets(input) {
    var spentByCategory = {};
    input.transactions.forEach(function (t) {
      if (t.type !== 'expense') return;
      spentByCategory[t.categoryId] = (spentByCategory[t.categoryId] || 0) + t.amount;
    });

    return input.budgets
      .filter(function (b) { return b.categoryId; })
      .map(function (b) {
        var progress = budgetProgress({
          amount: b.amount,
          spent: spentByCategory[b.categoryId] || 0,
          period: input.period,
          today: input.today
        });
        progress.categoryId = b.categoryId;
        progress.category = input.categoryMap[b.categoryId] || null;
        return progress;
      })
      .sort(function (a, b) { return b.percent - a.percent; });
  }

  JZ.stats = {
    inRange: inRange,
    inPeriod: inPeriod,
    currentRange: currentRange,
    ofType: ofType,
    summary: summary,
    dailyAverage: dailyAverage,
    compareWithPrev: compareWithPrev,
    byCategory: byCategory,
    dailySeries: dailySeries,
    top: top,
    groupByDay: groupByDay,
    streak: streak,
    activeDays: activeDays,
    budgetState: budgetState,
    budgetProgress: budgetProgress,
    categoryBudgets: categoryBudgets
  };
})(window.JZ = window.JZ || {});

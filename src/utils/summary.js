import { formatMonth } from './format';

export function calculateTotals(transactions) {
  return transactions.reduce(
    (acc, item) => {
      if (item.type === 'income') {
        acc.totalIncome += Number(item.amount || 0);
      } else {
        acc.totalExpense += Number(item.amount || 0);
      }
      acc.balance = acc.totalIncome - acc.totalExpense;
      return acc;
    },
    { totalIncome: 0, totalExpense: 0, balance: 0 }
  );
}

export function buildMonthlySummary(transactions) {
  const grouped = transactions.reduce((acc, item) => {
    const month = formatMonth(item.date);
    if (!acc[month]) {
      acc[month] = { month, income: 0, expense: 0, categories: {} };
    }

    if (item.type === 'income') {
      acc[month].income += Number(item.amount || 0);
    } else {
      acc[month].expense += Number(item.amount || 0);
    }

    if (!acc[month].categories[item.category]) {
      acc[month].categories[item.category] = 0;
    }
    acc[month].categories[item.category] += Number(item.amount || 0);
    return acc;
  }, {});

  return Object.values(grouped).sort((a, b) => (a.month < b.month ? 1 : -1));
}

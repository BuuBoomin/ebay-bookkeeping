import { toCents } from "@/lib/money";

type SaleAmounts = {
  sale_price: number;
  shipping_charged: number;
  refunded: number;
  fees: number;
  shipping_cost: number;
  cost_of_goods: number;
};

/** Money the buyer paid you, less any refund. */
export function saleIncomeCents(s: SaleAmounts): number {
  return toCents(s.sale_price) + toCents(s.shipping_charged) - toCents(s.refunded);
}

/** What you made on one sale after fees, postage and what the item cost you. */
export function saleProfitCents(s: SaleAmounts): number {
  return (
    saleIncomeCents(s) - toCents(s.fees) - toCents(s.shipping_cost) - toCents(s.cost_of_goods)
  );
}

export type Summary = {
  sales_count: number;
  income: number;
  fees: number;
  shipping_cost: number;
  cost_of_goods: number;
  purchases_total: number;
  expenses_total: number;
  stock_count: number;
  stock_cost: number;
};

/** Dashboard figures, all in cents. */
export function summarize(s: Summary) {
  const income = toCents(s.income);
  const sellingCosts = toCents(s.fees) + toCents(s.shipping_cost);
  const purchases = toCents(s.purchases_total);
  const expenses = toCents(s.expenses_total);
  const costOfGoods = toCents(s.cost_of_goods);
  return {
    salesCount: s.sales_count,
    income,
    sellingCosts,
    purchases,
    expenses,
    costOfGoods,
    /** Money in minus money out. */
    cashProfit: income - sellingCosts - purchases - expenses,
    /** Profit on the things you sold, counting what each one cost you. */
    itemProfit: income - sellingCosts - costOfGoods - expenses,
    stockCount: s.stock_count,
    stockCost: toCents(s.stock_cost),
  };
}

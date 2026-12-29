const held = { total: 0 };

function add(amount: number) {
  held.total += amount;

  return held.total;
}

export const tally = { add };

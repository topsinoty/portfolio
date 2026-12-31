const state = { count: 0 };

function get() {
  return state.count;
}

function set(value: number) {
  state.count = value;

  return state.count;
}

function add(amount: number) {
  state.count += amount;

  return state.count;
}

export const counter = { get, set, add };

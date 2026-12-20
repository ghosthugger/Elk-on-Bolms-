// Shared by Skip-Bo and the card table in the barn.
function shuffleDeck(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const HOLDEM = (() => {
  // 0..12 are clubs, then diamonds, hearts and spades. Each suit runs from two to ace.
  const rank = c => c % 13 + 2;
  const suit = c => Math.floor(c / 13);
  const names = ['Högt kort', 'Par', 'Två par', 'Triss', 'Stege', 'Färg', 'Kåk', 'Fyrtal', 'Färgstege', 'Royal flush'];
  function five(cards) {
    const counts = new Map();
    for (const c of cards) counts.set(rank(c), (counts.get(rank(c)) || 0) + 1);
    // Groups in descending multiplicity, then descending rank, give the kickers in order.
    let ranks = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || b - a);
    const groups = ranks.map(r => counts.get(r)).join('');
    const flush = cards.every(c => suit(c) === suit(cards[0]));
    if (ranks.join() === '14,5,4,3,2') ranks = [5, 4, 3, 2, 1];
    const straight = ranks[0] - ranks[4] === 4;
    const type = flush && straight ? (ranks[0] === 14 ? 9 : 8) :
      groups === '41' ? 7 : groups === '32' ? 6 : flush ? 5 : straight ? 4 :
      groups === '311' ? 3 : groups === '221' ? 2 : groups === '2111' ? 1 : 0;
    let score = type;
    for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] || 0);
    return { score, name: names[type] };
  }
  function best(seven) {
    let high = null;
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 7; j++) {
      const hand = five(seven.filter((_, k) => k !== i && k !== j));
      if (!high || hand.score > high.score) high = hand;
    }
    return high;
  }

  // Equal effective stacks. The two neighbours act first and can open for 10 FB.
  // After the elk raises they either call or fold, so no side pots are needed.
  function deal(stack) {
    const deck = shuffleDeck(Array.from({ length: 52 }, (_, i) => i));
    const ante = Math.min(stack, 10);
    const seats = ['Älgen (du)', 'Bonde-Berra', 'Kort-Kerstin'].map(name =>
      ({ name, cards: deck.splice(0, 2), paid: ante, folded: false }));
    const hero = seats[0], others = seats.slice(1);
    const table = { seats, board: deck.slice(0, 5), count: 0, result: '', prize: 0,
      pot: () => seats.reduce((sum, s) => sum + s.paid, 0), act };
    const live = () => seats.filter(s => !s.folded);
    function open() {
      table.call = Math.random() < 0.4 ? Math.min(10, stack - hero.paid) : 0;
      for (const s of others) if (!s.folded) s.paid += table.call;
    }
    function finish() {
      const players = live();
      let winners = players;
      if (players.length > 1) {
        table.count = 5;
        for (const s of players) s.hand = best([...s.cards, ...table.board]);
        const high = Math.max(...players.map(s => s.hand.score));
        winners = players.filter(s => s.hand.score === high);
      }
      const pot = table.pot();
      // Odd chips go to the first winners in seat order.
      winners.forEach((s, i) => s.win = Math.floor(pot / winners.length) + Number(i < pot % winners.length));
      table.prize = hero.win || 0;
      table.result = winners.length === 1 ? winners[0].name + ' tar potten på ' + pot + ' FB!' :
        winners.map(s => s.name + ' får ' + s.win + ' FB').join(' · ');
    }
    function act(action) {
      if (table.result) return;
      if (action === 'fold') {
        hero.folded = true;
        finish();
        return;
      }
      const target = action === 'all' ? stack : Math.min(stack, hero.paid + table.call + (action === 'raise' ? 20 : 0));
      for (const s of others) {
        if (s.folded || s.paid === target) continue;
        if (Math.random() < (target === stack ? 0.42 : 0.18)) s.folded = true;
        else s.paid = target;
      }
      hero.paid = target;
      if (live().length === 1 || target === stack || table.count === 5) finish();
      else {
        table.count = table.count ? table.count + 1 : 3;
        open();
      }
    }
    if (ante === stack) finish();
    else open();
    return table;
  }
  return { deal, best, rank, suit };
})();

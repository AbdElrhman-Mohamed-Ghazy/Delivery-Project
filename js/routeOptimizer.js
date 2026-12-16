-"use strict";
function routeTravel(order, M, closed) {
  var t = 0,
    seq = [0].concat(order);
  if (closed) seq.push(0);
  for (var i = 1; i < seq.length; i++) t += M.time[seq[i - 1]][seq[i]];
  return t;
}

function nnOrder(M, n) {
  var seen = { 0: true },
    cur = 0,
    order = [];
  for (var k = 0; k < n; k++) {
    var bj = -1,
      bt = Infinity;
    for (var j = 1; j <= n; j++) {
      if (!seen[j] && M.time[cur][j] < bt) {
        bt = M.time[cur][j];
        bj = j;
      }
    }
    order.push(bj);
    seen[bj] = true;
    cur = bj;
  }
  return order;
}

function shuffled(n) {
  var a = [];
  for (var i = 1; i <= n; i++) a.push(i);
  for (var i2 = a.length - 1; i2 > 0; i2--) {
    var j = Math.floor(Math.random() * (i2 + 1)),
      t = a[i2];
    a[i2] = a[j];
    a[j] = t;
  }
  return a;
}

function ox(p1, p2) {
  var n = p1.length,
    a = Math.floor(Math.random() * n),
    b = Math.floor(Math.random() * n);
  if (a > b) {
    var t = a;
    a = b;
    b = t;
  }
  var child = new Array(n).fill(0),
    used = {};
  for (var i = a; i <= b; i++) {
    child[i] = p1[i];
    used[p1[i]] = true;
  }
  var idx = (b + 1) % n;
  for (var k = 0; k < n; k++) {
    var g = p2[(b + 1 + k) % n];
    if (!used[g]) {
      child[idx] = g;
      idx = (idx + 1) % n;
    }
  }
  return child;
}

function twoOpt(order, M, closed) {
  var ch = order.slice(),
    improved = true,
    guard = 0;
  var best = routeTravel(ch, M, closed);
  while (improved && guard++ < 60) {
    improved = false;
    for (var i = 0; i < ch.length - 1; i++) {
      for (var j = i + 1; j < ch.length; j++) {
        var cand = ch
          .slice(0, i)
          .concat(ch.slice(i, j + 1).reverse(), ch.slice(j + 1));
        var cst = routeTravel(cand, M, closed);
        if (cst < best - 1e-9) {
          ch = cand;
          best = cst;
          improved = true;
        }
      }
    }
  }
  return { order: ch, fit: best };
}

function makeGA(M, n, closed) {
  var POP = 80,
    GENS = 250;
  var pop = [nnOrder(M, n)];
  var input = [];
  for (var i = 1; i <= n; i++) input.push(i);
  pop.push(input);
  while (pop.length < POP) pop.push(shuffled(n));

  var fit = pop.map(function (ch) {
    return routeTravel(ch, M, closed);
  });
  var bestIdx = 0;
  fit.forEach(function (f, i2) {
    if (f < fit[bestIdx]) bestIdx = i2;
  });
  var best = pop[bestIdx].slice(),
    bestFit = fit[bestIdx],
    gen = 0;

  function tournament() {
    var bi = -1,
      bf = Infinity;
    for (var k = 0; k < 3; k++) {
      var i3 = Math.floor(Math.random() * POP);
      if (fit[i3] < bf) {
        bf = fit[i3];
        bi = i3;
      }
    }
    return pop[bi];
  }

  function step(chunk) {
    for (var g = 0; g < chunk && gen < GENS; g++) {
      var order = pop
        .map(function (_, i4) {
          return i4;
        })
        .sort(function (x, y) {
          return fit[x] - fit[y];
        });
      var next = [pop[order[0]].slice(), pop[order[1]].slice()];
      while (next.length < POP) {
        var child =
          Math.random() < 0.9
            ? ox(tournament(), tournament())
            : tournament().slice();
        if (Math.random() < 0.25) {
          var a = Math.floor(Math.random() * n),
            b = Math.floor(Math.random() * n),
            tmp = child[a];
          child[a] = child[b];
          child[b] = tmp;
        }
        if (Math.random() < 0.15) child = twoOpt(child, M, closed).order;
        next.push(child);
      }
      pop = next;
      fit = pop.map(function (ch) {
        return routeTravel(ch, M, closed);
      });
      fit.forEach(function (f, i5) {
        if (f < bestFit) {
          bestFit = f;
          best = pop[i5].slice();
        }
      });
      var polished = twoOpt(best, M, closed);
      if (polished.fit < bestFit) {
        bestFit = polished.fit;
        best = polished.order;
      }
      gen++;
    }
    return gen >= GENS;
  }

  return {
    step: step,
    get best() {
      return best;
    },
    get bestFit() {
      return bestFit;
    },
    get gen() {
      return gen;
    },
    GENS: GENS,
  };
}

function bruteForce(M, n, closed) {
  if (n > 9) return null;
  var perm = [];
  for (var i = 1; i <= n; i++) perm.push(i);
  var best = Infinity;
  (function rec(arr, l) {
    if (l === arr.length) {
      var t = routeTravel(arr, M, closed);
      if (t < best) best = t;
      return;
    }
    for (var i2 = l; i2 < arr.length; i2++) {
      var t2 = arr[l];
      arr[l] = arr[i2];
      arr[i2] = t2;
      rec(arr, l + 1);
      var t3 = arr[l];
      arr[l] = arr[i2];
      arr[i2] = t3;
    }
  })(perm, 0);
  return best;
}

export { routeTravel, nnOrder, shuffled, ox, twoOpt, makeGA, bruteForce };

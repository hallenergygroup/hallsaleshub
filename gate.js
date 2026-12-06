/* Same passcode gate Hall Sales Hub already uses (app.js).
   Any manager who can unlock the hub can open the week synopsis.
   There is no separate user list. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HallGate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function sha256(str) {
    var ascii = unescape(encodeURIComponent(str));
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var mp = Math.pow, maxWord = mp(2, 32), result = '', words = [], asciiBitLength = ascii.length * 8, i, j;
    var hash = [], k = [], primeCounter = 0, isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mp(candidate, .5) * maxWord) | 0;
        k[primeCounter++] = (mp(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) { j = ascii.charCodeAt(i); words[i >> 2] |= j << ((3 - i) % 4) * 8; }
    words[words.length] = ((asciiBitLength / maxWord) | 0);
    words[words.length] = (asciiBitLength);
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }
  function passHash(code) { return sha256('hallsaleshub|' + code); }

  var PASS_KEY = 'hallsaleshub-pass-v1';
  var SKIP_KEY = 'hallsaleshub-passskip-v1';
  var SESSION_KEY = 'hss-unlocked';

  function hashes(configHash) {
    var stored = null;
    try { stored = localStorage.getItem(PASS_KEY); } catch (e) {}
    return [stored, configHash].filter(function (h) { return h && String(h).length === 64; });
  }

  return {
    sha256: sha256,
    passHash: passHash,
    hashes: hashes,
    PASS_KEY: PASS_KEY,
    SKIP_KEY: SKIP_KEY,
    SESSION_KEY: SESSION_KEY,
    STORE_KEY: 'hallsaleshub-v1',
    LOG_KEY: 'hallsaleshub-knocklog-v1',
    SET_KEY: 'hallsaleshub-settings-v1'
  };
});

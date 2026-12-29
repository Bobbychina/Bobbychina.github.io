(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.InkOnlineProtocol = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const VERSION = 4;
  const FORMATS = Object.freeze({1:'单局切磋',3:'三局两胜',5:'五局三胜'});
  const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const CHARACTERS = Object.freeze({ nameless: '无名', panshan: '磐山', mingxiao: '鸣霄', duchuan: '渡川', tingyu: '听雨', yanhui: '雁回', zhaoxue: '照雪' });
  const EDGES = ['jump', 'dive', 'dash', 'attackPress', 'heavy', 'skill2', 'ultimate'];
  function roomCode(value) {
    const code = String(value || '').trim().toUpperCase().replace(/[\s-]/g, '');
    return code.length === 10 && [...code].every(char => ALPHABET.includes(char)) ? code : null;
  }
  function randomCode() {
    const values = new Uint32Array(10);
    crypto.getRandomValues(values);
    return Array.from(values, value => ALPHABET[value % ALPHABET.length]).join('');
  }
  function profile(value = {}) {
    return {
      name: String(value.name || '').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 12) || '行者',
      character: Object.hasOwn(CHARACTERS, value.character) ? value.character : 'nameless'
    };
  }
  function command(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const {type, roundId, seq, revision}=value;
    if ([roundId,seq,revision].some(n=>n!==undefined&&(!Number.isSafeInteger(n)||n<0))) return null;
    const cmd={type};
    if (type==='ping'&&Number.isFinite(value.at)) return {type,at:value.at};
    if (type==='leave') return cmd;
    if (roundId!==undefined) cmd.roundId=roundId;
    if (revision!==undefined) cmd.revision=revision;
    if (type==='format'&&[1,3,5].includes(value.bestOf)) return {...cmd,bestOf:value.bestOf};
    if (type==='ready') return {...cmd,ready:value.ready===true};
    if (type==='rematch') return {...cmd,ready:value.ready!==false};
    if (type==='select'&&Object.hasOwn(CHARACTERS,value.character)) return {...cmd,character:value.character};
    if (type==='surrender'||type==='lobby') return cmd;
    if (type==='input'&&value.input&&typeof value.input==='object'&&!Array.isArray(value.input)) {
      const input = { move: [-1, 0, 1].includes(value.input.move) ? value.input.move : 0, attack: value.input.attack === true };
      for (const key of EDGES) input[key] = value.input[key] === true;
      if (seq!==undefined) cmd.seq=seq;
      return {...cmd,input};
    }
    return null;
  }
  function signalOptions(address) {
    const url = new URL(address || 'https://0.peerjs.com');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('信令地址应为 http:// 或 https:// 地址，不含账号和参数。');
    return { host: url.hostname, port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)), secure: url.protocol === 'https:', path: url.pathname, key: 'peerjs', debug: 0, pingInterval: 5000 };
  }
  return Object.freeze({ VERSION, FORMATS, CHARACTERS, EDGES, roomCode, randomCode, profile, command, signalOptions });
});

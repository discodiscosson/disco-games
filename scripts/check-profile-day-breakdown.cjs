const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ document:{addEventListener(){}},window:{addEventListener(){}},
  games:[{id:'mumla',name:'Mumla'},{id:'flag',name:'Flags'},{id:'car-plates',name:'Car Plates'}] });
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../mobile-shell/profile-activity.js'),'utf8'),context);
const result = vm.runInContext(`profileDayRows({day:'2026-12-22',games:[
 {game_id:'flag',points:2},{game_id:'mumla',points:3},{game_id:'mumla-eng',points:1},{game_id:'car-plates',points:6}
]},'2026-12-22')`,context);
assert.deepEqual(JSON.parse(JSON.stringify(result)),{rows:[{name:'Car Plates',points:6},{name:'Mumla',points:4},{name:'Flags',points:2}],total:12});
for(const payload of [null,{day:'2026-12-21',games:[]},{day:'2026-12-22',games:[{game_id:'flag',points:-1}]},{day:'2026-12-22',games:[{game_id:'flag',points:1.5}]}]){
 context.payload=payload;
 assert.equal(vm.runInContext("profileDayRows(payload,'2026-12-22')",context),null);
}
console.log('Profile day breakdown unit checks passed');

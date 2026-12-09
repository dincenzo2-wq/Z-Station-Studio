process.env.NODE_ENV = 'test';
process.env.HNH_TEST = '1';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),os=require('node:os');
const lib=require('../library'),search=require('../UI/search');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hnh-fixture-'));
process.on('exit',()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
test('incremental scan reuses metadata; excludes AppleDouble; deduplicates; detects changes/deletions/offline roots',async()=>{
 const root=path.join(temp,'sounds');fs.mkdirSync(root);const a=path.join(root,'đấm.wav');fs.writeFileSync(a,'audio');fs.writeFileSync(path.join(root,'._bad.wav'),'metadata');
 let index=await lib.scan([{path:root},{path:root}]);assert.equal(index.files.length,1);assert.equal(index.stats.added,1);index.files[0].duration=2;
 let next=await lib.scan([{path:root}],index);assert.equal(next.stats.unchanged,1);assert.equal(next.files[0].duration,2);
 fs.appendFileSync(a,'changed');next=await lib.scan([{path:root}],next);assert.equal(next.stats.changed,1);assert.equal(next.files[0].duration,undefined);
 fs.renameSync(root,root+'-offline');const offline=await lib.scan([{path:root}],next);assert.equal(offline.files.length,1);assert.equal(offline.warnings.length,1);
 fs.renameSync(root+'-offline',root);fs.unlinkSync(a);const empty=await lib.scan([{path:root}],next);assert.equal(empty.stats.removed,1);assert.equal(empty.files.length,0);
});
test('watcher receives native changes and debounces bursts',async()=>{
 let calls=0;const watcher=new lib.Watcher(()=>calls++);watcher.start([{path:temp}]);
 try{fs.writeFileSync(path.join(temp,'event.wav'),'one');fs.appendFileSync(path.join(temp,'event.wav'),'two');await new Promise(r=>setTimeout(r,1300));assert.equal(calls,1);}finally{watcher.close();}
});
test('Vietnamese phrases, đ, fuzzy, exact ranking, duration boundaries, unknown values',()=>{
 const file=basename=>({basename,folders:[]});assert.equal(search.norm('ĐẤM mạnh'),'dam manh');
 assert(search.score(file('heavy punch'),search.compile('tiếng đấm mạnh'))>search.score(file('wind'),search.compile('tiếng đấm mạnh')));
 assert(search.score(file('metal drop'),search.compile('kim loại rơi'))>0);
 assert(search.score(file('whoosh fast'),search.compile('whoosh nhanh'))>search.score(file('whoosh slow'),search.compile('whoosh nhanh')));
 assert(search.score(file('whoosh'),search.compile('whoosh'))>search.score(file('whoosh'),search.compile('whosh')));
 assert.equal(search.score(file('rain'),search.compile('zzzzzzz')),0);
 assert(search.score(file('untitled'),search.compile('động cơ'),['engine'])>0);
 assert(search.durationMatches(2,'2','2'));assert(!search.durationMatches(undefined,'0','10'));assert(search.durationMatches(undefined,'',''));
});
test('IPC migration, serialized settings, persistent cache, invalidation, duration persistence',async()=>{
 const handlers={},dataDir=path.join(temp,'data');fs.mkdirSync(dataDir);
 const electron={app:{getPath:()=>dataDir,whenReady:()=>({then:()=>{}}),on:()=>{}},ipcMain:{handle:(name,fn)=>handlers[name]=fn}};
 const filename=path.resolve(__dirname,'../main.js');
 const context={require:name=>name==='electron'?electron:name.startsWith('./')?require(path.resolve(__dirname,'..',name)):require(name),__dirname:path.dirname(filename),process,console,setTimeout,clearTimeout,setInterval,clearInterval};vm.createContext(context);vm.runInContext(fs.readFileSync(filename,'utf8')+'\nregisterIpc();',context);
 const userDir=path.join(dataDir,'HNH-SFX-Finder');fs.mkdirSync(userDir);const audio=path.join(temp,'cache.wav');fs.writeFileSync(audio,'audio');
 const stat=fs.statSync(audio),file={path:audio,size:stat.size,mtimeMs:stat.mtimeMs};
 fs.writeFileSync(path.join(userDir,'settings.json'),JSON.stringify({libraries:[],favorites:['old.wav'],recent:['old.wav'],usage:{'old.wav':4},ui:{trackIndex:2}}));
 const invoke=(name,...args)=>handlers[name](null,...args);
 await Promise.all([invoke('settings:update',{tags:{'old.wav':['tag']}}),invoke('settings:update',{collections:[{id:'one'}]})]);
 const settings=JSON.parse(fs.readFileSync(path.join(userDir,'settings.json')));assert.deepEqual(settings.favorites,['old.wav']);assert.equal(settings.ui.trackIndex,2);assert.equal(settings.tags['old.wav'][0],'tag');assert.equal(settings.collections[0].id,'one');
 assert.equal(await invoke('waveform:get',file),null);await invoke('waveform:put',file,{peaks:Array(900).fill(.5),duration:2});assert.equal((await invoke('waveform:get',file)).peaks.length,900);
 fs.writeFileSync(path.join(userDir,'sfx-index.json'),JSON.stringify({version:3,files:[file]}));assert.equal(await invoke('audio:metadata',file,2),true);assert.equal(JSON.parse(fs.readFileSync(path.join(userDir,'sfx-index.json'))).files[0].duration,2);
 fs.appendFileSync(audio,'changed');await assert.rejects(invoke('waveform:get',file));assert.equal(await invoke('audio:metadata',file,3),false);
 await assert.rejects(invoke('waveform:put',file,{peaks:[NaN],duration:1}));
});
test('Resolve regression: object collections, existing item reuse, fallback import, playhead and A2',async()=>{
 const filename=path.resolve(__dirname,'../main.js'),audio=path.join(temp,'resolve.wav');fs.writeFileSync(audio,'audio');
 const item={GetClipProperty:()=>audio};let clips=[],imports=0,appended;
 const mediaPool={GetRootFolder:()=>({GetClipList:()=>clips,GetSubFolderList:()=>[]}),ImportMedia:()=>{imports++;return {1:item};},AppendToTimeline:args=>{appended=args;return {1:{}};}};
 const timeline={GetSetting:()=>24,GetCurrentTimecode:()=>'01:00:02:00',GetStartTimecode:()=>'01:00:00:00',GetStartFrame:()=>86400,GetTrackCount:()=>3};
 const project={GetMediaPool:()=>mediaPool,GetCurrentTimeline:()=>timeline};
 const resolve={GetProjectManager:()=>({GetCurrentProject:()=>project}),GetMediaStorage:()=>({AddItemListToMediaPool:()=>({1:item})})};
 const electron={app:{getPath:()=>temp,whenReady:()=>({then:()=>{}}),on:()=>{}}};
 const ctx={require:n=>n==='electron'?electron:n.startsWith('./')?require(path.resolve(__dirname,'..',n)):require(n),__dirname:path.dirname(filename),process,console,setTimeout,clearTimeout,setInterval,clearInterval,__resolve:resolve};vm.createContext(ctx);vm.runInContext(fs.readFileSync(filename,'utf8')+'\nresolveObj=__resolve;initialized=true;',ctx);
 let result=await ctx.insertAtPlayhead(audio,2);assert.equal(result.ok,true);assert.equal(appended[0].trackIndex,2);assert.equal(appended[0].mediaType,2);assert.equal(appended[0].recordFrame,86448);assert.equal(appended[0].startFrame,undefined);
 result=await ctx.insertAtPlayhead(audio,2,{inSeconds:.5,outSeconds:1.5,duration:2});assert.equal(result.ok,true);assert.equal(appended[0].startFrame,12);assert.equal(appended[0].endFrame,35);assert.equal(appended[0].recordFrame,86448);assert.equal(appended[0].volume,undefined);
 result=await ctx.insertAtPlayhead(audio,2,{inSeconds:2,outSeconds:1,duration:3});assert.equal(result.ok,false);
 clips=[item];result=await ctx.importToMediaPool(audio);assert.equal(result.reused,true);assert.equal(imports,2);
 clips=[];mediaPool.ImportMedia=()=>{throw Error('fallback');};result=await ctx.importToMediaPool(audio);assert.equal(result.ok,true);assert.match(result.method,/MediaStorage/);
 assert.equal(ctx.tcToFrames('00:01:00;02',29.97),1800);
});

test('trim: 24/25/29.97/60 fps, range validation, source cap, full clip',()=>{const {trimFrames}=require('../trim');assert.equal(trimFrames(null,24),null);for(const fps of [24,25,29.97,60]){const r=trimFrames({inSeconds:1,outSeconds:2,duration:3},fps);assert.equal(r.startFrame,Math.round(fps));assert.equal(r.endFrame,Math.round(2*fps)-1);}assert.deepEqual(trimFrames({inSeconds:0,outSeconds:2,duration:2},24,47),{startFrame:0,endFrame:46});for(const r of [{inSeconds:-1,outSeconds:1,duration:2},{inSeconds:1,outSeconds:1,duration:2},{inSeconds:0,outSeconds:3,duration:2},{inSeconds:NaN,outSeconds:1,duration:2},{inSeconds:0,outSeconds:.001,duration:2}])assert.throws(()=>trimFrames(r,24));});

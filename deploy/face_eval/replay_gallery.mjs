import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {Tracker} from "../../apps/ui/src/camera/tracking.mjs";

const path="apps/ui/src/camera/tracking.mjs";
const baseline=execFileSync("git",["show",`${process.env.JAITRA_BASELINE_REF || "HEAD"}:${path}`]);
const {Tracker:Before,bridge:beforeBridge}=await import("data:text/javascript;base64,"+baseline.toString("base64"));
const rows=JSON.parse(readFileSync(0,"utf8"));
const shirt=[0,0,.33,0,0,.33,0,0,0,.34,0,0];

for (const [index,row] of rows.entries()) {
  for(const [version,Constructor] of [["before",Before],["after",Tracker]]) {
    const tracker=new Constructor();
    let flips=0,confirm=null,last,wrong=0;
    for(let time=0;time<60000;time+=250) {
      const phase=time%10000;
      const variants=row.variants[Math.floor(time/10000)%row.variants.length];
      const variant=phase<1500 ? 0 : phase<2500 ? 1 : phase<3500 ? 2 : phase<4500 ? 3 : phase<6500 ? 4 : phase<8500 ? 5 : 0;
      const hidden=variant===4 && phase<5500;
      const box=[100+2*Math.sin(time/333),100,100,100];
      const [track]=tracker.update(hidden ? [] : [box],time,()=>shirt,()=>true);
      const rgb=[80,60,90];
      let carried;
      if (version==="before") {
        for (const missed of tracker.tracks.filter(t=>!t.chain && t.shirt)) beforeBridge(missed,rgb,time);
        if (track && (track.shirt || track.identity.name)) carried=beforeBridge(track,rgb,time);
      }
      if (track && (version==="before" || variant<4) && (version==="after" || time%500===0)) {
        const id=variants[variant];
        track.identity.vote(id,time,id);
        if (version==="after" && track.identity.name) track.shirt={rgb:shirt};
      }
      const label=track?.identity.name ?? carried ?? tracker.tracks.find(t=>t.carried)?.identity.name ?? null;
      if (label===row.id && confirm===null) confirm=time;
      if (confirm!==null && last!==undefined && label!==last && time!==confirm) flips++;
      if (label && label!==row.id) wrong++;
      last=label;
    }
    console.log(JSON.stringify({person:row.id==="jaitra" ? "Jaitra" : `enrolled-${index+1}`,
      version,flipsPerMinute:flips,firstConfirmMs:confirm,wrongFrames:wrong}));
  }
}

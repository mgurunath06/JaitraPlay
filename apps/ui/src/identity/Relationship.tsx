import choices from "../../../core/jaitra_core/relations.json";
import type { PersonProfile } from "./types";

export type Person = Pick<PersonProfile,"id"|"name"|"relationship"|"nickname"|"side">;
export function metadata({id,name,relationship,nickname,side}:Person):Person {
  return {id,name,relationship,nickname,side};
}
export const blank:Person={id:"",name:"",relationship:"other"};
/** Relations that may carry "Father's side" / "Mother's side". */
export const sided=new Set(["grandmother","grandfather","aunt","uncle"]);
const sideLabel={father:"Father's side",mother:"Mother's side"} as const;
function label(key:string) {
  return Object.hasOwn(choices,key) ? choices[key as keyof typeof choices][0] : key;
}
export function related(person:Person, relationship:string):Person {
  return {...person,relationship,side:sided.has(relationship)?person.side??null:null};
}
export function called(p:Person) {
  return p.nickname?.trim() || p.name;
}
export function relationLabel(p:Person) {
  const base=label(p.relationship);
  return p.side && sided.has(p.relationship) ? `${base} (${sideLabel[p.side]})` : base;
}
export function description(p:Person) {
  return called(p)+" — "+relationLabel(p);
}
export function greeting(p:Person) {
  return "Hi "+called(p)+"!";
}
export function Relationship({person,change}:{person:Person;change:(p:Person)=>void}) {
  const relation=Object.hasOwn(choices,person.relationship)?person.relationship:"other";
  return <>
    <label>Relationship <select value={relation} onChange={e=>change(related(person,e.target.value))}>
      {Object.entries(choices).map(([id,[text]])=><option key={id} value={id}>{text}</option>)}
    </select></label>
    {sided.has(relation) && <label>Side <select value={person.side??""}
      onChange={e=>change({...person,side:(e.target.value||null) as Person["side"]})}>
      <option value="">Not set</option>
      <option value="father">{sideLabel.father}</option>
      <option value="mother">{sideLabel.mother}</option>
    </select></label>}
    {relation==="other" && <label>Other <input maxLength={64} placeholder="Type relationship"
      value={person.relationship==="other"?"":person.relationship}
      onChange={e=>change({...person,relationship:e.target.value||"other"})}/></label>}
    <label>Jaitra calls them <input maxLength={64} placeholder="Nickname (optional)"
      value={person.nickname??""}
      onChange={e=>change({...person,nickname:e.target.value})}/></label>
  </>;
}

import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { blank, description, greeting, related } from "./Relationship";
import { Family } from "./Family";

afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("previews a folder and submits only the tapped face with a relationship and nickname",async()=>{
  const scan={token:"local",total:1,done:0,groups:[],skips:[]};
  const people=vi.fn(async(action,params)=>{
    if(action==="get") return [];
    if(params.action==="preview") return scan;
    if(params.action==="start") return {...scan,done:1,groups:[{key:"files",faces:[
      {file:0,photo:"one",id:"a"},{file:0,photo:"two",id:"b"}]}]};
    return {...scan,done:1};
  });
  vi.stubGlobal("jaitra",{people});
  render(<Family onChild={vi.fn()}/>);
  fireEvent.click(screen.getByText("Add from photos"));
  await waitFor(()=>expect(screen.getByText("From photos")).toBeEnabled());
  fireEvent.click(screen.getByText("From photos"));
  fireEvent.click(await screen.findByText("Start scan"));
  const choices=await screen.findAllByText("#1");
  fireEvent.click(choices[1]);
  fireEvent.change(screen.getByLabelText("Name"),{target:{value:"Leela"}});
  fireEvent.change(screen.getByLabelText("Relationship"),{target:{value:"grandmother"}});
  expect(screen.getByPlaceholderText("Nickname (optional)")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Side"),{target:{value:"father"}});
  fireEvent.change(screen.getByPlaceholderText("Nickname (optional)"),{target:{value:"Granny"}});
  fireEvent.click(screen.getByText("Confirm 1 face"));
  await waitFor(()=>expect(people).toHaveBeenCalledWith("family",expect.objectContaining({
    action:"save",ids:["files","b"],person:expect.objectContaining({name:"Leela",nickname:"Granny",relationship:"grandmother",side:"father"})
  })));
  await waitFor(()=>expect(screen.queryByText("Who is this?",{exact:false})).toBeNull());
  fireEvent.click(screen.getByText(/Finish ·/));
  await waitFor(()=>expect(people).toHaveBeenCalledWith("family",{action:"finish",token:"local"}));
});
it("uses plain English relations, the family side and an optional nickname",()=>{
  const p={...related({...blank,name:"Leela"},"grandmother"),side:"mother" as const};
  expect(greeting(p)).toBe("Hi Leela!");
  expect(greeting({...p,nickname:"Granny"})).toBe("Hi Granny!");
  expect(description(p)).toBe("Leela — Grandmother (Mother's side)");
  expect(related(p,"grandfather").side).toBe("mother");
  expect(related(p,"friend").side).toBeNull();
  expect(description(related({...blank,name:"Ravi"},"uncle"))).toBe("Ravi — Uncle");
});

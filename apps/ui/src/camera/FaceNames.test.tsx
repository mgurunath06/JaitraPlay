import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FaceNames } from "./FaceNames";
import { peopleRequest } from "../identity/people";
import { requestFaces } from "./facePipeline";

vi.mock("../identity/people",()=>({peopleRequest:vi.fn()}));
vi.mock("./facePipeline",()=>({requestFaces:vi.fn()}));
const face = {id:2,x:20,y:20,w:80,h:80,jitter:0,name:"Unknown",steady:true};
const props = {width:640,height:480,adult:true};
beforeEach(()=>{
  vi.useFakeTimers();
  vi.mocked(peopleRequest).mockResolvedValue([]);
  vi.mocked(requestFaces).mockResolvedValue({results:[{personId:"jaitra"}]});
});
afterEach(()=>{cleanup();vi.clearAllMocks();vi.useRealTimers();});
async function click(label:string) {
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:label}));});
}
it("enrolls only the tapped smaller track without waiting for recognition and checks a fresh crop",async()=>{
  const view=render(<FaceNames {...props} faces={[face]}/>);
  await click("+ Name");
  await click("Jaitra");
  await click("Save");
  for(let i=0;i<7;i++){
    await act(async()=>vi.advanceTimersByTimeAsync(450));
    view.rerender(<FaceNames {...props} faces={[{...face,id:1,w:200,capture:"wrong"},
      {...face,x:20+i,capture:String(i),steady:i!==0}]}/>);
  }
  expect(requestFaces).toHaveBeenCalledWith(["1","2","3","4","5","6"],expect.objectContaining({id:"jaitra"}));
  await act(async()=>vi.advanceTimersByTimeAsync(800));
  view.rerender(<FaceNames {...props} faces={[{...face,capture:"live"}]}/>);
  await act(async()=>{});
  expect(requestFaces).toHaveBeenCalledWith(["live"],{verify:"jaitra"});
  expect(screen.getByText("Remembered!")).toBeVisible();
});
it("requires a child-screen hold and cancels on track loss",async()=>{
  const view=render(<FaceNames {...props} adult={false} faces={[face]}/>);
  await click("+ Name");
  expect(peopleRequest).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByText("+ Name"),{key:"Enter"});
  await act(async()=>vi.advanceTimersByTimeAsync(2000));
  await click("Father");
  await click("Save");
  await act(async()=>vi.advanceTimersByTimeAsync(1100));
  view.rerender(<FaceNames {...props} adult={false} faces={[{...face,id:3}]}/>);
  expect(screen.getByText(/lost sight/)).toBeVisible();
  expect(requestFaces).not.toHaveBeenCalled();
});
it("renames and confirms forgetting by stable person ID",async()=>{
  vi.mocked(peopleRequest).mockResolvedValue([{id:"dad",name:"Dad",relationship:"father"}]);
  render(<FaceNames {...props} faces={[{...face,name:"Dad",personId:"dad"}]}/>);
  await click("Dad ⋯");
  fireEvent.change(screen.getByLabelText("Name"),{target:{value:"Papa"}});
  await click("Rename");
  expect(peopleRequest).toHaveBeenCalledWith("rename",{id:"dad",name:"Papa",relationship:"father"});
  await click("Dad ⋯");
  await click("Forget this person");
  await click("Yes, forget");
  expect(peopleRequest).toHaveBeenCalledWith("delete","dad");
});

it("adds only the chosen camera track to a saved relative and keeps their nickname",async()=>{
  const mum={id:"mum",name:"Priya",relationship:"mother",nickname:"Mum"};
  vi.mocked(peopleRequest).mockResolvedValue([mum]);
  const other={...face,id:9,capture:"wrong"};
  const view=render(<FaceNames {...props} faces={[face,other]}/>);
  await act(async()=>{fireEvent.click(screen.getAllByText("+ Name")[0]);});
  fireEvent.change(screen.getByLabelText(/Add more views of/),{target:{value:"mum"}});
  await click("Save");
  for(let i=0;i<6;i++){
    await act(async()=>vi.advanceTimersByTimeAsync(450));
    view.rerender(<FaceNames {...props} faces={[other,{...face,angle:1,capture:String(i)}]}/>);
  }
  expect(requestFaces).toHaveBeenCalledWith(["0","1","2","3","4","5"],{
    ...mum,append:true,angles:[1,1,1,1,1,1]
  });
});

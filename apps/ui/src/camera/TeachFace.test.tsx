import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { peopleRequest } from "../identity/people";
import { TeachFace } from "./TeachFace";
import { requestFaces, type FaceBox } from "./facePipeline";

vi.mock("./facePipeline",()=>({requestFaces:vi.fn()}));
vi.mock("../identity/people",()=>({peopleRequest:vi.fn()}));
vi.mock("../components/mimo",()=>({speakMimo:vi.fn()}));
afterEach(()=>{cleanup();vi.useRealTimers();vi.clearAllMocks();});

const face:FaceBox={
  id:1,x:100,y:50,w:110,h:100,name:"Unknown",steady:true,jitter:0,capture:"first",
  view:{track:"lesson",time:1,yaw:0,pitch:0,expression:"neutral",size:100,clear:true,distance:"desk"},
};

it("collects a guided sequence before asking for a name and saving",async()=>{
  vi.useFakeTimers();
  vi.mocked(peopleRequest).mockResolvedValue([]);
  const saved=vi.fn();
  const page=render(<TeachFace adult faces={[face]} onChange={saved}/>);
  await act(async()=>fireEvent.click(screen.getByText("Teach Mimo who this is")));
  expect(screen.queryByLabelText("Name")).toBeNull();
  const variants=[
    {}, {yaw:23}, {yaw:-23}, {pitch:-17}, {pitch:17}, {expression:"smile"},
    {expression:"open"}, {}, {}, {}, {size:78},
  ];
  for (const [i, values] of variants.entries()) {
    act(()=>vi.advanceTimersByTime(5100));
    page.rerender(<TeachFace adult onChange={saved} faces={[{
      ...face, capture:`view-${i}`, view:{...face.view!,...values,time:i+1},
      hand:i===7 ? "Thumb_Up" : i===8 || i===9 ? "Open_Palm" : undefined,
      handX:i===8 ? .4 : i===9 ? .48 : undefined,
    }]}/>);
  }
  expect(requestFaces).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Name"),{target:{value:"Jaitra"}});
  await act(async()=>fireEvent.click(screen.getByText("Remember me")));
  expect(requestFaces).toHaveBeenCalledWith(expect.arrayContaining(["view-0","view-10"]),
    expect.objectContaining({id:"jaitra",append:true,views:expect.arrayContaining([
      expect.objectContaining({track:"lesson",expression:"smile"}),
    ])}));
  expect(saved).toHaveBeenCalledWith(true);
});

it("discards a partial lesson when the face continuity changes",async()=>{
  vi.useFakeTimers();
  vi.mocked(peopleRequest).mockResolvedValue([]);
  const page=render(<TeachFace adult faces={[face]}/>);
  await act(async()=>fireEvent.click(screen.getByText("Teach Mimo who this is")));
  act(()=>vi.advanceTimersByTime(5100));
  page.rerender(<TeachFace adult faces={[{...face,capture:"accepted"}]}/>);
  act(()=>vi.advanceTimersByTime(5100));
  page.rerender(<TeachFace adult faces={[{...face,capture:"wrong",view:{...face.view!,track:"new",yaw:20}}]}/>);
  expect(screen.getByText(/lost sight/)).toBeVisible();
  expect(requestFaces).not.toHaveBeenCalled();
});

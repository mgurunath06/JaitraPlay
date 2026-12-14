import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IdentityRoom } from "./IdentityRoom";
import { identityRequest } from "./client";
import { peopleRequest } from "./people";
import { requestFaces, startFaces } from "../camera/facePipeline";

vi.mock("./client", () => ({ identityRequest: vi.fn() }));
vi.mock("./people", () => ({ peopleRequest: vi.fn() }));
vi.mock("../camera/facePipeline", () => ({ requestFaces: vi.fn(), startFaces: vi.fn() }));

const stop = vi.fn();
const stopFaces = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(peopleRequest).mockResolvedValue([]);
  vi.mocked(identityRequest).mockResolvedValue(null);
  vi.mocked(startFaces).mockReturnValue(stopFaces);
  vi.stubGlobal("navigator", {mediaDevices:{getUserMedia:vi.fn().mockResolvedValue({
    getTracks: () => [{stop}], getVideoTracks: () => [],
  })}});
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const room = <IdentityRoom open paused={false} quiet onClose={vi.fn()} />;
const flush = async () => { await act(async () => { await Promise.resolve(); }); };

it("auto-captures six steady views, then reopens directly in live mode until an adult holds Enroll again", async () => {
  const view = render(room);
  await flush();
  fireEvent.click(screen.getByText("Enroll Jaitra"));
  const display = vi.mocked(startFaces).mock.calls[0][2];
  const ctx = {clearRect:vi.fn(),beginPath:vi.fn(),roundRect:vi.fn(),stroke:vi.fn(),
    measureText:()=>({width:80}),fill:vi.fn(),fillText:vi.fn()};
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation((() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext);
  const frame = (steady:boolean, crop:string) => act(() => {
    vi.advanceTimersByTime(1500);
    display([{id:1,x:100,y:100,w:150,h:150,name:"Unknown",steady,crop,jitter:0}],640,480,"GPU","");
  });
  frame(false,"skip");
  expect(ctx.roundRect).toHaveBeenCalledWith(390,100,150,150,12);
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow","0");
  for (let i=0;i<6;i++) frame(true,String(i));
  fireEvent.click(screen.getByText("Save Jaitra for future sessions"));
  await flush();
  expect(requestFaces).toHaveBeenCalledWith(["0","1","2","3","4","5"],true);
  view.unmount();
  expect(stop).toHaveBeenCalled();
  expect(stopFaces).toHaveBeenCalled();
  vi.mocked(peopleRequest).mockResolvedValue([{id:"jaitra",model:"buffalo_l-w600k-r50"}]);
  render(room);
  await flush();
  expect(screen.getByLabelText("Face labels")).toBeVisible();
  expect(screen.queryByRole("progressbar")).toBeNull();
  fireEvent.pointerDown(screen.getByText("Enroll again"));
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.getByRole("progressbar")).toBeVisible();
});

it("offers fresh enrollment for incompatible legacy descriptors without auto-capturing", async () => {
  vi.mocked(identityRequest).mockResolvedValue({saved:true});
  render(room);
  await flush();
  fireEvent.click(screen.getByText("Advanced"));
  expect(screen.getByText(/older face model/)).toBeVisible();
  expect(screen.getByText("Enroll Jaitra")).toBeVisible();
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText(/Is it you/i)).toBeNull();
});

it("keeps camera off when storage fails", async () => {
  vi.mocked(peopleRequest).mockRejectedValue(Error());
  render(room);
  await flush();
  expect(screen.getByRole("alert")).toHaveTextContent("Could not load");
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  vi.mocked(peopleRequest).mockResolvedValue([]);
  fireEvent.click(screen.getByRole("button", {name:"Try again"}));
  await flush();
  expect(screen.getByText(/Still learning Jaitra/)).toBeVisible();
});

it("loads profiles after a network failure and a 503 without reopening", async () => {
  const people = await vi.importActual<typeof import("./people")>("./people");
  vi.mocked(peopleRequest).mockImplementation(people.peopleRequest);
  const fetchProfiles = vi.fn()
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValueOnce(new Response(null, {status:503}))
    .mockResolvedValue(Response.json([{id:"jaitra", model:"buffalo_l-w600k-r50"}]));
  vi.stubGlobal("fetch", fetchProfiles);
  render(room);
  await flush();
  expect(screen.getByRole("status")).toHaveTextContent("Loading profiles");
  await act(async () => { await vi.advanceTimersByTimeAsync(1499); });
  expect(fetchProfiles).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(fetchProfiles).toHaveBeenCalledTimes(3);
  expect(screen.getByText(/I know Jaitra/)).toBeVisible();
});

it("lets a grown-up review and remove a learned photo",async()=>{
  vi.mocked(peopleRequest).mockResolvedValue([{id:"jaitra",name:"Jaitra",model:"buffalo_l-w600k-r50"}]);
  const people=vi.fn().mockResolvedValueOnce({enabled:true,paused:false,views:[
    {id:"abc",key:[0,0,"smile",1,"desk"],trusted:false,photo:"YWJj"},
  ]}).mockResolvedValue({enabled:true,paused:false,views:[]});
  vi.stubGlobal("jaitra",{people});
  const page=render(room);
  await flush();
  fireEvent.click(screen.getByText("Choose a person"));
  await flush();
  fireEvent.click(screen.getByRole("button",{name:"Jaitra"}));
  await flush();
  fireEvent.click(screen.getByAltText("Front"));
  fireEvent.click(screen.getByText("Not Jaitra"));
  await flush();
  expect(people).toHaveBeenLastCalledWith("album","jaitra/album/remove-abc");
  expect(screen.queryByAltText("Front")).toBeNull();
  page.rerender(<IdentityRoom open paused={false} adult={false} quiet onClose={vi.fn()}/>);
  expect(screen.queryByText("Face album")).toBeNull();
});

it("requires a continuous two-second hold after choosing restore", async () => {
  const stamp = "2026-12-13_1835";
  const people = vi.fn().mockResolvedValueOnce([stamp]).mockRejectedValueOnce(Error());
  vi.stubGlobal("jaitra", {people});
  render(room);
  await flush();
  fireEvent.click(screen.getByText("Backups"));
  await flush();
  fireEvent.click(screen.getByText("Restore this backup"));
  const button = screen.getByText(/Hold 2 seconds to confirm/);
  fireEvent.keyDown(button, {key:"Enter"});
  act(() => vi.advanceTimersByTime(1999));
  fireEvent.keyUp(button, {key:"Enter"});
  act(() => vi.advanceTimersByTime(100));
  expect(people).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(button, {key:"Enter"});
  act(() => vi.advanceTimersByTime(2000));
  await flush();
  expect(people).toHaveBeenLastCalledWith("restore", stamp);
});

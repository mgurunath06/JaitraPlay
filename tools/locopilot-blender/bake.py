"""Run after source.mjs with blender -b --factory-startup -P tools/locopilot-blender/bake.py."""
import json
from pathlib import Path

import bpy
import numpy as np

out = Path("apps/ui/public/locopilot").resolve()
work = Path(".tools")


def export(name):
    bpy.ops.export_scene.gltf(
        filepath=str(out / (name + ".glb")), export_format="GLB",
        export_draco_mesh_compression_enable=True, export_draco_position_quantization=16,
        export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_attributes=True,
    )


bpy.ops.wm.read_factory_settings(use_empty=True)
for key, parts in json.loads((work / "stock.json").read_text()).items():
    for index, part in enumerate(parts):
        if not part:
            continue
        points = np.array(part["position"]).reshape(-1, 3)
        points = points[:, [0, 2, 1]]
        points[:, 1] *= -1
        name = key + ("Glass" if index else "Body")
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points.tolist(), [], np.arange(len(points)).reshape(-1, 3).tolist())
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        uv = mesh.uv_layers.new()
        uv.data.foreach_set("uv", np.array(part["uv"], dtype="f"))
        paint = mesh.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="POINT")
        rgb = np.array(part["color"]).reshape(-1, 3)
        rgb *= np.clip(.73 + points[:, 2:3] * .09, .75, 1)
        rgba = np.column_stack((rgb, np.ones(len(rgb)))).astype("f")
        paint.data.foreach_set("color", rgba.ravel())
        mesh.update()
export("fleet")

# Sample foliage triangles across the crown, preserving the scanned distribution and UVs.
for asset, target in [("wild_rooibos_bush", 950), ("tree_small_02", 2400)]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str((work / asset / "model.gltf").resolve()))
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.separate(type="MATERIAL")
        bpy.ops.object.mode_set(mode="OBJECT")
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        mesh = obj.data
        bpy.context.view_layer.objects.active = obj
        if "leaves" in obj.active_material.name or "bush" in asset:
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(mesh)
            step = max(1, len(bm.faces) // target)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index % step], context="FACES")
            bmesh.ops.split_edges(bm, edges=list(bm.edges))
            for face in bm.faces:
                center = face.calc_center_median()
                for v in face.verts:
                    v.co = center + (v.co - center) * (6 if "tree" in asset else 2)
            bm.to_mesh(mesh)
            bm.free()
        else:
            mod = obj.modifiers.new("Simplify", "DECIMATE")
            mod.ratio = min(1, 850 / len(mesh.polygons))
            bpy.ops.object.modifier_apply(modifier=mod.name)
    export(asset)

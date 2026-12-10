# Research

## First idea steps

1. Create a point cloud
2. Define what it means to be under or over a surface
3. Fill said pointcloud
4. Map the point cloud data to a triangle
5. render the triangle

## What I would like to build

- Inspiration: https://www.youtube.com/watch?v=M3iI2l0ltbE

Challanges:

- How do efficently represent a pointcloud like world?
  - My guess is first let's use a chunking system for infinite worlds
  - Secondly we can recognize that the chunks are procedural so we only need to save world edits
  - Thirdly we can store the pointcloud inside the chunk as a linear buffer (Think photo storage)
  - Finally instead of defining a grid cell for each cell, we can run our program along the chunk with the grids at each point
- Can we do this on the gpu efficently
  - I see no reason we can't use a compute shader to implement this (How does that interop with three.js?)

- A scene that can show the cube outlines for each gridcell
- A scene that can show the pointcloud for each gridcell
  - A slider to change the isolevel
  - A toggle to either shade the points or only show the full / empty space.
- Toggle for interopolation
- Brush for editing
  - Right click: Add's to the sphere within the pointcloud around the brush
  - left click: does the opposite
  - Investigate subdividing regions continously for more detail (And raising / lowering the resolution of the point cloud around the player)
- Terrain generation
  - Texturing based off surface properties, and height
  - Water layer.

## Definitions

- IsoSurface: A 3d surface that connects all "similar" points in it's space.
- Facet: A flat surface or face of a 3D shape

## Sources

- https://paulbourke.net/geometry/polygonise/
- https://deep110.github.io/posts/blogs/2022-06-25-terrain-editor-marching-cubes.html
- https://www.youtube.com/watch?v=M3iI2l0ltbE

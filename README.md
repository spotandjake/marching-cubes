# Marching Cubes

Hosted Demo: https://spotandjake.github.io/marching-cubes/

This project is a "basic" implementation of an infinite procedurally generated world with support for world editing based on marching cubes.

![A basic image of the world](./imgs/main.png)

## What is marching cubes?

Marching Cubes is a well known computer graphics algorithm invented in 1987 with primary applications being rendering CT and MRI scan data. The algorithm can be used to generate polygonal meshes from a scalar field. When thinking of a scalar field I like to imagine a 3D grid of points, where each point is assigned a scalar value representing some property of the space, such as density, temperature or distance from a surface. The meaning of these values depends a lot on the implementation, what really matters is how they are distributed relative to a chosen threshold, commonly called the **isolevel** or **isovalue**. I personally find the term `isolevel` somewhat unintuitive but a simple way of thinking of it is that it defines a set threshold within a scalar field where two regions can be considered different, for instance distinguishing "inside" from "outside", or "solid" from "air". The specific meaning depends on the application, what matters is weather a value falls above or below this threshold.

The goal of the Marching Cubes algorithm is to approximate the boundary between these two regions by generating an approximation of a mesh along the `isosurface`, the set of locations where the scalar field equals the `isolevel`.

The algorithm works by traversing the grid (scalar field) one cube (8 points) at a time. Each cube has eight corner points, and we compare their scalar values against the `isolevel`. This gives us eight binary classifications, which can be combined into an 8-bit case index. If all eight corners fall on the same side of the `isolevel`, the cube contains no surface crossing and can be skipped. Otherwise, the cube intersects the `isosurface` and needs to be processed.

This is where the interesting part happens. Each of the cube's twelve edges is checked to determine whether its endpoints lie on opposite sides of the `isolevel`. If they do, the surface must cross that edge. We calculate the intersection point using linear interpolation between the two endpoint values, allowing us to position vertices more accurately than simply placing them at grid points (the approach used for interpolation can differ).

While determining the resulting triangles might initially sound complicated, there's a useful observation that makes the algorithm remarkably efficient: there are only $2^8 = 256$ possible corner classifications. These cases can be precomputed and stored in lookup tables that describe which edges intersect the surface and how those intersections should be connected into triangles. As a result, a typical implementation mostly consists of comparing scalar values, constructing a case index, performing a couple of table lookups, and interpolating the resulting vertex positions.

There are some ambiguities in the original 256-case formulation, particularly when diagonally opposed corners produce configurations where the surface can connect in multiple ways, but that's an exercise for a different day.

## What does it have to do with procedural generation?

Now that we understand what Marching Cubes is, why did I go and write a terrain generator?

Terrain generation can be approached in many different ways, one of the most common being procedural noise. Believe it or not, though, generating the terrain itself isn't necessarily the difficult part; it's turning that terrain into an actual mesh that can be rendered. Imagine we're given a 3D grid of noise values. How would we turn that into a terrain surface?

In a voxel-based game like Minecraft, we can take a relatively straightforward approach: use a noise map to generate a heightmap, then fill in the corresponding blocks wherever necessary. However, this approach represents every voxel as an individual cube, which can result in a large number of unnecessary faces and triangles, particularly between adjacent solid blocks.

Marching Cubes offers another approach. Rather than rendering every voxel as a cube, we can use a scalar field to represent the terrain and extract an isosurface from it. This produces a continuous surface made up of triangles, allowing us to represent complex terrain without having to render every individual voxel (it's not perfectly efficient but it's pretty good).

So, if we can generate a scalar field that represents the shape of our desired terrain, we can use Marching Cubes to turn it into a mesh. This gives us a relatively efficient way to generate detailed, procedurally generated terrain.

## My implementation

Now that we've covered some of the theory, I can start explaining my implementation. I broke the system down into three main components: a `World`, `Chunk`s, and a `mesh` function, and I'm using three.js for the main rendering as that wasn't really a major interest to me.

## World

Let's start with the `World`. The basic idea is that this class is responsible for managing chunks, generating new ones, unloading unnecessary ones, and storing edits across the world.

As we have procedurally generated terrain I thought it would be really cool to support an effectively infinite world, which introduces some major challenges. The basic approach I took is to maintain a set of `Chunk`s around the player. As the player moves into new chunks, we unload chunks outside the view distance and generate new ones within it, leaving the actual terrain generation and Marching Cubes logic to the `Chunk` itself.

We generate chunks in a circle around the player, and whenver the player moves to a new chunk we re-evaluate the chunks in the scene, iterating a circle around the player and adding new chunks to the list while disposing of old ones. This allows us to progressively build the surrounding world without generating terrain that the player is unlikely to see. There is some more to this but it's described in the `Editing` section below.

## Chunks

Unlike other sandbox games such as Minecraft, we support effectively infinite worlds in all directions (although browser limitations can introduce practical constraints). Rather than thinking of a `Chunk` as a rectangular subdivision of a space, ours is a cube containing a scalar field that describes the terrain within that region of space. Each chunk is largely disposable because most of its data is procedurally generated and can be reconstructed when needed, allowing the `World` to unload and regenerate chunks without having to persist all of their underlying terrain data.

The first point of interest when it comes to chunks is terrain generation. While there are many approaches to procedural terrain generation, I decided to use procedural noise for my implementation. I have a more detailed write up of this process in the codebase itself, but essentially, we combine several noise channels at different scales to introduce interesting, artistically controlled features into the terrain. Unlike traditional heightmap based terrain, we also interpolate into cave systems as the world gets deeper, allowing us to generate more interesting underground structures, this is a bit different then a game like minecraft which carves the caves after initial terrain generation, I am giving up some control but it produces some rather interesting geometries and a world full of caves.

The second point of interest is that each chunk owns its mesh and uses the `mesh` function to generate it. Whenever the terrain is modified or its underlying scalar field changes, we mark the chunk as dirty. This means the chunk needs to use the `mesh` function to regenerate its mesh before it can be rendered again. This keeps Marching Cubes separate from the world management system and gives each chunk responsibility for maintaining its own renderable geometry.

This also has an important performance benefit: editing one region of the world only requires regenerating the meshes of affected chunks rather than rebuilding the entire world. This is particularly important for CPU-based Marching Cubes, where avoiding unnecessary mesh generation can make a significant difference.

## Editing

One of the main benefits of using Marching Cubes and scalar fields for terrain is that implementing world editing becomes relatively straightforward. At its core, editing simply involves modifying the scalar field in the region we want to change and regenerating the affected meshes. At least in theory, two things complicate this considerably are chunks and infinite worlds.

Chunks complicate editing because a single operation can span multiple chunks. Additionally, neighboring chunks share samples along their boundaries so that the generated surfaces connect correctly. This means we need to identify every affected chunk, apply the edit to its scalar field, and ensure the shared boundary samples remain consistent. Whenever an edit affects a chunk, its mesh must also be marked dirty. I'm not particularly happy with my current implementation of this. It's not especially efficient, but the faster approach I experimented with was considerably less readable, so I opted for the simpler implementation given the time constraints and it's effectiveness.

The second challenge is persistence. Since we're constantly unloading and regenerating chunks, it would be pretty jarring if you made a change to the world only for it to disappear when you returned later. There are many solutions to this the most optimal I can think of off the top of my head is to store a the difference of the current scalar field and initial terrain's scalar field, then compress this data (most likely with basic running length compression, or maybe quad tree's). However the most simple approach I could think of and one I chose to implement is to record individual edits and replay them whenever a chunk is re-generated. We first generate the chunk's procedural terrain, then apply any previously recorded edits before generating its mesh.

This approach certainly isn't the most efficient, particularly as the number of edits grows, but for a simple demo it provides a very good user experience and a good foundation for more sophisticated approaches, such as storing edits in spatially grouped regions. It also has some interesting benefits that we wouldn't get from a traditional approach, for instance we could replay edits to reconstruct the world at different points in time (undo, redo), and we don't need to persist underlying terrain data because it can siple by generated again (other approaches would enable this).

### Mesh

This is arguably the most important function in the application. It takes a scalar field (typically from a chunk) and runs the Marching Cubes algorithm over it, generating the vertices and triangles needed to represent its surface.

Given the performance constraints of CPU-based mesh generation, particularly in JavaScript, I had to spend quite a bit of time optimizing this function. While the source code may not look exactly like the algorithm described earlier, the underlying steps are still the same (I have a better description of my optimized version in the code base itself).

Ideally, we could offload much of this work to the GPU using compute shaders. However, implementing this efficiently and integrating it with Three.js would have been a fairly substantial undertaking. There were a few challenges in particular:

- **Rendering backend:** I would need to move from Three.js's WebGL renderer to its WebGPU renderer to take advantage of compute shaders.
- **Algorithm porting:** I would need to port Marching Cubes to a GPU shader, rethinking some of the CPU optimizations to better suit parallel execution and avoiding approaches that rely on dynamic memory allocation.
- **Geometry output:** I would need an efficient way to generate and write the resulting geometry directly into GPU buffers. Reading the generated geometry back to the CPU before uploading it for rendering would undermine many of the performance benefits I was trying to achieve.

Given the time available, I decided to stick with CPU-based generation.

The implementation largely follows the core algorithm described earlier, with additional caching and optimizations to avoid redundant calculations and unnecessary work. There's still room for improvement, but at this point, the returns from further optimization are becoming increasingly marginal.

## Interesting Optimizations

Below is a list of optimizations I would have liked to implement but didn't get time:

- GPU based marching cubes: Would greatly speed up performance
- Chunk Generation Queue: Would reduce hitching while moving by queueing chunks to be generated and generating them over time instead of blocking the main thread.
- Pre-emptive chunk queue: Would generate chunks just outside of the players render distance in the background so they're ready for when we move (This would average some of the movement time and reduce hitching while not exploring).
- Better Edit Map: Investigate storing edits as a spatial mapping instead of recording them individually.
- Deferred meshing: Prioritize meshing in front of the player, and leave chunks behind the player to the background.

## Features

Below is a list of features I would have liked to implement but didn't get time:

- Better caves / terrain: Investigate better layering approaches for cave generation, maybe carving caves like minecraft.
- Structures / trees: Mixing traditional structure generation with my terrain (interesting because we need to find acceptable places to place things)
- Water / Lakes: This is interesting because it works directly with teh scalar field but needs to be represented outside of it not using marching cubes for proper transparency, and it interacts with the terrain generation.
- Collision / Physics: I think three.js makes this easy but it requires more gameplay design and mechanics
- Clouds: Either volumetric or an interesting idea would be to make clouds using marching cubes around volumes, but this would likely pose some issues.

## Takeaways

This project gave me an opportunity to revisit procedural terrain generation and explore techniques I hadn't previously implemented, particularly Marching Cubes. I came away with a much better understanding of how the algorithm works, where it is useful, and how it can be integrated into a larger terrain system. I also gained practical experience with terrain editing, chunk management, and approaches to storing and reconstructing effectively infinite worlds.

## Inspiration

I used these implementations for inspiration though most of the optimizations and logic here is my own:

- https://www.youtube.com/watch?v=M3iI2l0ltbE
- https://paulbourke.net/geometry/polygonise/
- https://www.youtube.com/watch?v=M3iI2l0ltbE
- https://deep110.github.io/posts/blogs/2022-06-25-terrain-editor-marching-cubes.html

As per the terrain generation, I have worked with that in the past so I'm not sure the exact source of the algorithm I used however it was tuned by hand and is a pretty standard implementation (I know minecraft uses a similar approach).

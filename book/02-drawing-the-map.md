# Chapter 2 — Drawing the Map

Before you cook, you look at what's actually in the kitchen. Before you build, you draw the map.

The temptation, standing in front of an empty-fridge problem, is to start typing. There's a
particular flavor of comfort in it — a repo, a `terraform init`, the feeling of momentum. I've
learned to distrust that feeling. Motion isn't progress, and at the edge a wrong turn taken
confidently is expensive, because you don't get to quietly fix it later from a browser tab. The
first real work wasn't code. It was a whiteboard, and a stubborn refusal to draw the first box
until I understood the shape of the thing.

And the thing had a shape, once I stopped fighting it. Three worlds, each with its own way of
failing, and the whole trick was refusing to let one world's failure become another's.

The first world is the public internet. Out here you treat it as a hostile hallway you're forced
to walk through, never a room you live in. It carries traffic between sites when it feels like
it, and that's *all* it does. Nothing on the secure side listens to it. Nothing on the secure
side depends on it being there. The day it vanishes should be a day nobody downrange even
notices.

The second world is the sovereign site — the actual place, the vehicle or the tent or the
outpost, where the mesh peers find each other, where the data lives on encrypted disks, where
the picture gets made. This is the room you live in. Everything that matters has to keep working
here even when the first world is gone, because the whole premise of the job is that the first
world *will* be gone.

The third world is the management plane — how you enroll a new device, how you push a change, how
you see the health of the fleet. And the hardest-won line on the whole map was this one: the
management plane is never, ever in the data path. You enroll through it, you administer through
it, and then you get it out of the way. If two edge nodes need a server in the middle to be alive
before they can share a single radar track, then the day that server is unreachable — and at the
edge that day always comes — the picture goes dark for a reason that has nothing to do with the
mission. I've watched that exact failure take down other people's systems. The map exists to make
it impossible in ours.

Which led to the decision the rest of the book is really about: **no central hub in the data
path.** Peers talk to peers. The picture is assembled at the edge, from the edge, and the cloud —
when it's there at all — is a convenience, never a load-bearing wall. It's an easy sentence to
write and a hard discipline to keep, because every few weeks something would tempt me to sneak a
little dependency back into the middle "just for now." Half of engineering at the edge is saying
no to your own conveniences.

The last decision was the one my ego liked least: assemble, don't invent. There is a version of
this story where I build the mesh and the data fabric myself, from scratch, and it is a very
flattering story. It is also a bad idea. The edge is the worst possible place to be debugging
your own novel networking protocol by headlamp at 3am. So the map stood on proven parts. A
WireGuard mesh to answer *who can reach whom* — encrypted, kernel-fast, auditable. A data fabric
on top to answer *what the data means and where it flows* — publish here, subscribe there, no
broker in the middle. I'd spend my originality on the parts that were genuinely new problems, and
I'd spend everyone else's hard-won reliability on the parts that weren't. (Later I'd meet a
competitor who made the opposite bet — built the whole protocol themselves — and that comparison
taught me more than I expected. But that's a later chapter.)

That was the map. Three worlds kept honestly apart, no hub in the middle, built from parts that
already worked. It fit on a single whiteboard. Everything that follows — the mesh that "crashed,"
the server I had to make disappear, the coalition partners onboarded in hours instead of months —
is really just the long, stubborn fight to keep the real system faithful to that drawing, while
the network and the hardware and the calendar all pushed the other way.

You draw the map so that later, when it's 3am and nothing works and you can't remember why you
made a choice, the map remembers for you. Draw it first. Draw it honestly. Then start cooking.

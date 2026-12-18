import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { PORTFOLIO_TAG } from '@/lib/portfolio-cache';
import { connectToDatabase } from '@/lib/mongodb';
import { Portfolio, IProject } from '@/models/Portfolio';
import { authenticateRequest } from '@/lib/auth';

/**
 * Returns the portfolio document that is LIVE on the public website.
 * Uses the same lookup order as GET /api/portfolio so both always agree:
 * newest isActive document first, otherwise newest document overall.
 */
async function getActivePortfolio() {
  const active = await Portfolio.findOne({ isActive: true }).sort({ createdAt: -1 }).lean();
  if (active) return active;
  return Portfolio.findOne().sort({ createdAt: -1 }).lean();
}

/** Same as above, but creates an (empty) active portfolio if none exists yet. */
async function getOrCreateActivePortfolio() {
  const existing = await getActivePortfolio();
  if (existing) return existing;
  const created = await Portfolio.create({ profileName: 'Main Portfolio', isActive: true });
  return created.toObject();
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: 'Unauthorized: Valid JWT session required' },
    { status: 401 }
  );
}

function cleanString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function cleanTags(v: unknown): string[] {
  return Array.isArray(v)
    ? v.map((t) => cleanString(t)).filter(Boolean)
    : [];
}

// GET /api/projects            -> list (supports ?category= and ?limit=)
// GET /api/projects?id=<id>    -> single project
export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');
    const limitParam = searchParams.get('limit');
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;
    const id = searchParams.get('id');

    const portfolioDoc = await getActivePortfolio();
    let projects: IProject[] = portfolioDoc?.projects || [];

    if (id) {
      const single = projects.find((p) => p.id === id);
      if (!single) {
        return NextResponse.json(
          { success: false, error: 'Project not found', data: null },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, data: single });
    }

    if (category && category !== 'All') {
      projects = projects.filter(
        (p) =>
          p.category?.toLowerCase() === category.toLowerCase() ||
          p.tags?.some((t: string) => t.toLowerCase() === category.toLowerCase())
      );
    }

    if (limit && limit > 0) {
      projects = projects.slice(0, limit);
    }

    return NextResponse.json({ success: true, count: projects.length, data: projects });
  } catch (error) {
    console.error('Error fetching projects:', error);
    return NextResponse.json(
      { success: false, error: errorMessage(error, 'Failed to fetch projects'), data: [] },
      { status: 500 }
    );
  }
}

// POST /api/projects -> add a new project (placed first, like the admin panel does)
async function handlePOST(req: Request) {
  try {
    const authUser = await authenticateRequest(req);
    if (!authUser) return unauthorized();

    await connectToDatabase();
    const body = await req.json();

    const title = cleanString(body.title);
    const category = cleanString(body.category);
    const description = cleanString(body.description);
    if (!title || !category || !description) {
      return NextResponse.json(
        { success: false, error: 'title, category and description are required' },
        { status: 400 }
      );
    }

    const project = {
      id: cleanString(body.id) || `p-${Date.now()}`,
      title,
      category,
      description,
      image: cleanString(body.image),
      tags: cleanTags(body.tags),
      metrics: cleanString(body.metrics) || '40% Impact Lift',
      year: cleanString(body.year) || String(new Date().getFullYear()),
      liveUrl: cleanString(body.liveUrl),
      githubUrl: cleanString(body.githubUrl),
    };

    const doc = await getOrCreateActivePortfolio();

    if ((doc.projects || []).some((p: IProject) => p.id === project.id)) {
      return NextResponse.json(
        { success: false, error: `A project with id "${project.id}" already exists` },
        { status: 409 }
      );
    }

    await Portfolio.updateOne(
      { _id: doc._id },
      { $push: { projects: { $each: [project], $position: 0 } } }
    );

    return NextResponse.json({ success: true, message: 'Project added', data: project }, { status: 201 });
  } catch (error) {
    console.error('Error adding project:', error);
    return NextResponse.json(
      { success: false, error: errorMessage(error, 'Failed to add project') },
      { status: 500 }
    );
  }
}

// PUT /api/projects?id=<id> (or id in body) -> update fields of an existing project
async function handlePUT(req: Request) {
  try {
    const authUser = await authenticateRequest(req);
    if (!authUser) return unauthorized();

    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const body = await req.json();
    const id = searchParams.get('id') || cleanString(body.id);

    if (!id) {
      return NextResponse.json({ success: false, error: 'Project id is required' }, { status: 400 });
    }

    const doc = await getActivePortfolio();
    const existing = (doc?.projects || []).find((p: IProject) => p.id === id);
    if (!doc || !existing) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const merged = {
      id,
      title: body.title !== undefined ? cleanString(body.title) : existing.title,
      category: body.category !== undefined ? cleanString(body.category) : existing.category,
      description: body.description !== undefined ? cleanString(body.description) : existing.description,
      image: body.image !== undefined ? cleanString(body.image) : existing.image,
      tags: body.tags !== undefined ? cleanTags(body.tags) : existing.tags || [],
      metrics: body.metrics !== undefined ? cleanString(body.metrics) : existing.metrics,
      year: body.year !== undefined ? cleanString(body.year) : existing.year,
      liveUrl: body.liveUrl !== undefined ? cleanString(body.liveUrl) : existing.liveUrl || '',
      githubUrl: body.githubUrl !== undefined ? cleanString(body.githubUrl) : existing.githubUrl || '',
    };

    if (!merged.title || !merged.category || !merged.description) {
      return NextResponse.json(
        { success: false, error: 'title, category and description cannot be empty' },
        { status: 400 }
      );
    }

    await Portfolio.updateOne(
      { _id: doc._id, 'projects.id': id },
      { $set: { 'projects.$': merged } }
    );

    return NextResponse.json({ success: true, message: 'Project updated', data: merged });
  } catch (error) {
    console.error('Error updating project:', error);
    return NextResponse.json(
      { success: false, error: errorMessage(error, 'Failed to update project') },
      { status: 500 }
    );
  }
}

// DELETE /api/projects?id=<id> -> remove a project
async function handleDELETE(req: Request) {
  try {
    const authUser = await authenticateRequest(req);
    if (!authUser) return unauthorized();

    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Project id is required' }, { status: 400 });
    }

    const doc = await getActivePortfolio();
    if (!doc || !(doc.projects || []).some((p: IProject) => p.id === id)) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    await Portfolio.updateOne({ _id: doc._id }, { $pull: { projects: { id } } });

    return NextResponse.json({ success: true, message: 'Project deleted' });
  } catch (error) {
    console.error('Error deleting project:', error);
    return NextResponse.json(
      { success: false, error: errorMessage(error, 'Failed to delete project') },
      { status: 500 }
    );
  }
}


export async function POST(req: Request) {
  const res = await handlePOST(req);
  // Data changed -> drop the cached copy so visitors get the new content right away
  if (res.ok) revalidateTag(PORTFOLIO_TAG, { expire: 0 });
  return res;
}

export async function PUT(req: Request) {
  const res = await handlePUT(req);
  // Data changed -> drop the cached copy so visitors get the new content right away
  if (res.ok) revalidateTag(PORTFOLIO_TAG, { expire: 0 });
  return res;
}

export async function DELETE(req: Request) {
  const res = await handleDELETE(req);
  // Data changed -> drop the cached copy so visitors get the new content right away
  if (res.ok) revalidateTag(PORTFOLIO_TAG, { expire: 0 });
  return res;
}

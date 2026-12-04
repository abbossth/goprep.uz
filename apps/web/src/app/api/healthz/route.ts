import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'goprep-web',
    timestamp: new Date().toISOString(),
  });
}

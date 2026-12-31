import type { APIRoute } from 'astro';
import { buildToolFragment } from '../../../lib/compare-columns';
import { loadTools } from '../../../lib/tools';

export async function getStaticPaths() {
  const tools = (await loadTools()).filter((tool) => tool.tier !== 'related');
  return tools.map((tool) => {
    const built = buildToolFragment(tool);
    return {
      params: { file: built.file },
      props: { payload: built.payload },
    };
  });
}

export const GET: APIRoute = ({ props }) =>
  new Response(props.payload as string, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });

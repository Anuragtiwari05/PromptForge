import { NextResponse } from "next/server";
import { EnvError, getServerEnv } from "@/env";
import { getServiceStatus } from "@/lib/health";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

export function GET() {
  const time = new Date().toISOString();

  try {
    const env = getServerEnv();
    return NextResponse.json(
      {
        status: "ok",
        time,
        llmMock: env.LLM_MOCK,
        services: getServiceStatus(env),
      },
      { headers },
    );
  } catch (error) {
    if (error instanceof EnvError) {
      // Variable names only. Never echo a value.
      return NextResponse.json(
        {
          status: "error",
          time,
          problems: error.issues.map((issue) => issue.variable),
        },
        { status: 503, headers },
      );
    }
    throw error;
  }
}

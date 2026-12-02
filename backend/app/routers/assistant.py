from fastapi import APIRouter
from ..schemas import AIChatRequest, AIChatResponse
from ..services.ai_advisor import answer_financial_query

router = APIRouter(prefix="/api/assistant", tags=["AI Financial Assistant"])

@router.post("/chat", response_model=AIChatResponse)
async def chat_with_assistant(payload: AIChatRequest):
    result = await answer_financial_query(
        question=payload.question,
        portfolio_ctx=payload.portfolio_context,
        scenario_ctx=payload.scenario_context,
        asset_ctx=payload.asset_context
    )
    return AIChatResponse(
        answer=result.get("answer", ""),
        educational_concepts=result.get("educational_concepts", []),
        suggested_followups=result.get("suggested_followups", []),
        disclaimer="Assetra is strictly an educational financial simulator. Not certified financial advice. Simulated past performance does not guarantee future results."
    )

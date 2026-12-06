import assert from 'assert';
import { buildVerifiedKnowledgeDocuments, retrieveAndRerank } from '../src/server/ai/ragService.ts';
import { executeAgentTool } from '../src/server/ai/agentTools.ts';
import { POST as chatPost } from '../app/api/chat/route.ts';
import { isNvidiaConfigured } from '../src/server/ai/nvidiaClient.ts';

async function main() {
  console.log('===============================================================');
  console.log('DEYSLA — NVIDIA Chatbot, RAG & Agent Tools Verification');
  console.log('===============================================================\n');

  // 1. Test Knowledge Document Builder (temporarily unset DB_USER so static fallback runs if PG isn't local)
  const origDbUser = process.env.DB_USER;
  const origDbUrl = process.env.DATABASE_URL;
  delete process.env.DB_USER;
  delete process.env.DATABASE_URL;

  try {
    const docs = await buildVerifiedKnowledgeDocuments();
    assert(docs.length > 50, `Expected >50 knowledge docs, got ${docs.length}`);
    console.log(`[PASS] Knowledge builder produced ${docs.length} verified documents.`);

    // 2. Test English & Arabic retrieval
    const enPassages = await retrieveAndRerank('Cisco firewall cybersecurity', 5);
    assert(enPassages.length > 0, 'Expected English retrieval results');
    console.log(`[PASS] English RAG retrieval returned ${enPassages.length} passages (top: "${enPassages[0].title}")`);

    const arPassages = await retrieveAndRerank('ما هي حلول التكنولوجيا المؤسسية', 5);
    assert(arPassages.length > 0, 'Expected Arabic retrieval results');
    console.log(`[PASS] Arabic RAG retrieval returned ${arPassages.length} passages (top: "${arPassages[0].title}")`);

    // 3. Test Agent Tools (read-only)
    const prodRes = await executeAgentTool('search_products', JSON.stringify({ query: 'firewall', limit: 3 }));
    assert(prodRes.success === true && prodRes.products.length > 0, 'search_products failed');
    console.log(`[PASS] search_products returned ${prodRes.products.length} products.`);

    const brandRes = await executeAgentTool('search_brands', JSON.stringify({ query: 'Cisco' }));
    assert(brandRes.success === true && brandRes.brands.length > 0, 'search_brands failed');
    console.log(`[PASS] search_brands returned ${brandRes.brands.length} brands.`);

    const companyRes = await executeAgentTool('get_company_info', '{}');
    assert(companyRes.success === true && companyRes.offices.length >= 3, 'get_company_info failed');
    console.log(`[PASS] get_company_info returned ${companyRes.offices.length} regional offices.`);

    // 4. Test Confirmation Guard on submit_customer_inquiry & submit_quotation_request
    const unconfirmedInq = await executeAgentTool(
      'submit_customer_inquiry',
      JSON.stringify({
        name: 'Test User',
        email: 'test@example.com',
        message: 'Need pricing for 10 switches',
        confirmed: false,
      })
    );
    assert(unconfirmedInq.requiresConfirmation === true, 'Expected requiresConfirmation=true when confirmed=false');
    console.log('[PASS] submit_customer_inquiry blocked unconfirmed submission (requiresConfirmation=true).');

    const invalidInq = await executeAgentTool(
      'submit_customer_inquiry',
      JSON.stringify({
        name: 'A',
        email: 'not-an-email',
        message: 'hi',
        confirmed: true,
      })
    );
    assert(invalidInq.success === false && typeof invalidInq.error === 'string', 'Expected validation error');
    console.log('[PASS] submit_customer_inquiry rejected invalid arguments.');

    const unconfirmedRfq = await executeAgentTool(
      'submit_quotation_request',
      JSON.stringify({
        name: 'Test Buyer',
        email: 'buyer@company.com',
        phone: '+966500000000',
        companyName: 'Test Corp',
        items: [{ title: 'Cisco Switch', quantity: 2 }],
        confirmed: false,
      })
    );
    assert(unconfirmedRfq.requiresConfirmation === true, 'Expected RFQ requiresConfirmation=true');
    console.log('[PASS] submit_quotation_request blocked unconfirmed submission (requiresConfirmation=true).');

    // 5. Test /api/chat route validation & response
    const badReq = new Request('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    const badRes = await chatPost(badReq);
    assert(badRes.status === 400, `Expected 400 on empty message, got ${badRes.status}`);
    console.log('[PASS] /api/chat rejected empty message with HTTP 400.');

    const validReq = new Request('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What services does DEYSLA offer?', language: 'en' }),
    });
    const validRes = await chatPost(validReq);
    const validJson: any = await validRes.json();
    assert(validRes.status === 200 && validJson.success === true, 'Expected 200 success from /api/chat');
    console.log(
      `[PASS] /api/chat returned 200 (modelUsed=${validJson.modelUsed}, nvidiaConfigured=${isNvidiaConfigured()})`
    );

    console.log('\n[ALL CHATBOT OFFLINE/VALIDATION TESTS PASSED]');
  } finally {
    if (origDbUser !== undefined) process.env.DB_USER = origDbUser;
    if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
  }
}

main().catch((err) => {
  console.error('[TEST FAILED]', err);
  process.exit(1);
});

const BASE_URL = 'http://localhost:5001/api';

async function runTests() {
  console.log('=== STARTING WHATSAPP PORTAL & REPLACEMENT INTEGRATION TESTS ===\n');
  let passed = 0;
  let failed = 0;

  const assert = (condition, msg) => {
    if (condition) {
      console.log(`✅ PASS: ${msg}`);
      passed++;
    } else {
      console.error(`❌ FAIL: ${msg}`);
      failed++;
    }
  };

  try {
    // 1. Health check
    const healthRes = await fetch(`${BASE_URL}/health`);
    const health = await healthRes.json();
    assert(health.success === true, 'API Server health check is OK');

    // 2. Webhook verification
    const verifyToken = 'vkmedialine-whatsapp-webhook-token';
    const challenge = '1158201444';
    const verifyUrl = `${BASE_URL}/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=${challenge}`;
    const verifyRes = await fetch(verifyUrl);
    const verifyText = await verifyRes.text();
    assert(verifyText === challenge, 'Meta Webhook GET verification returned challenge correctly');

    // 3. Login as Admin
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: 'Admin@123' }),
    });
    const loginData = await loginRes.json();
    assert(loginData.success === true && loginData.data?.accessToken, 'Admin logged in successfully');
    const token = loginData.data.accessToken;
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 4. Inbound Webhook: Receive Inbound Customer Message
    const inboundPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '109876543210987',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: { display_phone_number: '+91 98765 43210', phone_number_id: '101234567890123' },
                contacts: [{ profile: { name: 'Arjun Mehta' }, wa_id: '919845098450' }],
                messages: [
                  {
                    from: '919845098450',
                    id: `wamid.HBgLTEST_${Date.now()}`,
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    text: { body: 'Hello VK Medialine, can I get a status update on my replacement motherboard?' },
                    type: 'text',
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const webhookPostRes = await fetch(`${BASE_URL}/whatsapp/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inboundPayload),
    });
    assert(webhookPostRes.status === 200, 'Meta Webhook POST inbound message received with 200 OK');

    // Wait for DB async processing
    await new Promise((r) => setTimeout(r, 600));

    // 5. Inbound Webhook: Message Status Update
    const statusPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '109876543210987',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                statuses: [
                  {
                    id: `wamid.HBgLMTEyMjMzNDQ1NQ==_02`,
                    status: 'read',
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    recipient_id: '919845098450',
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const statusPostRes = await fetch(`${BASE_URL}/whatsapp/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(statusPayload),
    });
    assert(statusPostRes.status === 200, 'Meta Webhook POST status update received with 200 OK');

    // 6. List Conversations
    const convsRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations`, { headers: authHeaders });
    const convsData = await convsRes.json();
    assert(convsData.success === true && Array.isArray(convsData.data), 'Listed WhatsApp portal conversations');
    const conversations = convsData.data;
    assert(conversations.length > 0, `Found ${conversations.length} conversations in inbox`);

    // Verify 24-hour service window calculation on conversation
    const firstConv = conversations[0];
    assert(firstConv.serviceWindow !== undefined, 'Conversation includes 24h serviceWindow status metadata');
    console.log(`   ℹ️ First Conv Service Window: isOpen=${firstConv.serviceWindow?.isOpen}, remainingHours=${firstConv.serviceWindow?.remainingHours}h`);

    // 7. Get Single Conversation Details
    const singleConvRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}`, { headers: authHeaders });
    const singleConv = await singleConvRes.json();
    assert(singleConv.success === true && singleConv.data?.messages, 'Retrieved full conversation details with messages and ticket');

    // 8. Test 24-Hour Messaging Policy on Expired Window Conversation
    const expiredConv = conversations.find((c) => c.serviceWindow?.isOpen === false);
    if (expiredConv) {
      const blockedRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${expiredConv.id}/messages`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ body: 'This freeform text should be blocked outside 24h window' }),
      });
      const blockedData = await blockedRes.json();
      assert(
        blockedRes.status === 400 && blockedData.message?.includes('Customer Service Window has expired'),
        '24-Hour Customer Service Window policy enforced: Freeform text blocked outside window'
      );
    }

    // 9. Send Approved Template on Conversation
    const templateSendRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/messages`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        messageType: 'TEMPLATE',
        templateCode: 'product_received',
        templateParams: {
          customer_name: firstConv.contact?.name || 'Valued Customer',
          ticket_number: firstConv.replacement?.ticketNumber || 'REP-2026-00001',
          product_name: firstConv.replacement?.productName || 'Dell Board',
          serial_number: 'DL-MB-88129A',
          replacement_status: 'RECEIVED',
        },
      }),
    });
    const templateData = await templateSendRes.json();
    assert(templateData.success === true, 'Sent approved Meta WhatsApp Template with parameter substitution');

    // 10. Mark Conversation as Read
    const markReadRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/read`, {
      method: 'PATCH',
      headers: authHeaders,
    });
    const markReadData = await markReadRes.json();
    assert(markReadData.success === true, 'Marked conversation as read and triggered Meta read receipt');

    // 11. Create a Replacement Ticket with automated WhatsApp trigger
    const newRepRes = await fetch(`${BASE_URL}/replacements`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customerId: firstConv.customerId || 1,
        productName: 'Gigabyte RTX 4070 Ti Graphics Card',
        brand: 'Gigabyte',
        model: 'RTX 4070 Ti Gaming OC',
        oldSerialNo: 'GB-RTX-88419',
        newSerialNo: 'GB-RTX-99520',
        reportedIssue: 'Fan bearing noise and display artifacts during 3D stress test',
        warrantyStatus: 'IN_WARRANTY',
        notifyOnWhatsApp: true,
      }),
    });
    const newRepData = await newRepRes.json();
    assert(newRepData.success === true && newRepData.data?.ticketNumber, `Created new replacement ticket: ${newRepData.data?.ticketNumber}`);
    const newReplacementId = newRepData.data.id;

    // 12. Update Replacement Status (transitions to READY_FOR_COLLECTION with WhatsApp notify)
    const updateRepRes = await fetch(`${BASE_URL}/replacements/${newReplacementId}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        status: 'READY_FOR_COLLECTION',
        newSerialNo: 'GB-RTX-99520',
        diagnosisRemarks: 'VRAM module thermal pad replaced and stress-tested pass.',
        notifyOnWhatsApp: true,
      }),
    });
    const updateRepData = await updateRepRes.json();
    assert(updateRepData.success === true, 'Updated replacement status to READY_FOR_COLLECTION with automated WhatsApp notification');

    // 13. Link Replacement to Conversation
    const linkRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/link-replacement`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ replacementId: newReplacementId }),
    });
    const linkData = await linkRes.json();
    assert(linkData.success === true, 'Linked replacement ticket directly to active conversation');

    // 14. Internal Staff Notes CRUD
    const addNoteRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/notes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ note: 'Test note: Customer confirmed courier pickup for 5 PM.', isPinned: true }),
    });
    const addNoteData = await addNoteRes.json();
    assert(addNoteData.success === true && addNoteData.data?.id, 'Created staff-only internal note');
    const noteId = addNoteData.data.id;

    const delNoteRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/notes/${noteId}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    const delNoteData = await delNoteRes.json();
    assert(delNoteData.success === true, 'Deleted internal staff note');

    // 15. Conversation Labels
    const labelsRes = await fetch(`${BASE_URL}/whatsapp-portal/labels`, { headers: authHeaders });
    const labelsData = await labelsRes.json();
    assert(labelsData.success === true && labelsData.data?.length >= 8, `Found ${labelsData.data?.length} WhatsApp labels`);
    const testLabelId = labelsData.data[0].id;

    const addLabelRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/labels`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ labelId: testLabelId }),
    });
    const addLabelData = await addLabelRes.json();
    assert(addLabelData.success === true, 'Assigned label to conversation');

    // 16. Staff Assignment / Transfer
    const assignRes = await fetch(`${BASE_URL}/whatsapp-portal/conversations/${firstConv.id}/assign`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ assignedStaffId: 2, notes: 'Transferred to receptionist desk' }),
    });
    const assignData = await assignRes.json();
    assert(assignData.success === true, 'Assigned and transferred conversation to staff member');

    // 17. Quick Replies
    const qrRes = await fetch(`${BASE_URL}/whatsapp-portal/quick-replies`, { headers: authHeaders });
    const qrData = await qrRes.json();
    assert(qrData.success === true && qrData.data?.length >= 8, `Listed ${qrData.data?.length} quick replies`);

    // 18. Templates List
    const tplRes = await fetch(`${BASE_URL}/whatsapp-portal/templates`, { headers: authHeaders });
    const tplData = await tplRes.json();
    assert(tplData.success === true && tplData.data?.length >= 4, `Listed ${tplData.data?.length} Meta-approved templates`);

    // 19. WhatsApp Reports & Analytics
    const reportsRes = await fetch(`${BASE_URL}/whatsapp-portal/reports`, { headers: authHeaders });
    const reportsData = await reportsRes.json();
    assert(
      reportsData.success === true &&
      reportsData.data?.summary?.totalMessages > 0 &&
      Array.isArray(reportsData.data?.staffBreakdown),
      'Generated comprehensive WhatsApp reports with incoming/outgoing metrics & staff breakdown'
    );

    // 20. WhatsApp Settings & Health Check
    const settingsRes = await fetch(`${BASE_URL}/whatsapp-portal/settings`, { headers: authHeaders });
    const settingsData = await settingsRes.json();
    assert(settingsData.success === true && settingsData.data?.webhookVerifyToken, 'Retrieved WhatsApp Cloud API settings');

    const webhookLogsRes = await fetch(`${BASE_URL}/whatsapp-portal/settings/webhook-logs`, { headers: authHeaders });
    const webhookLogsData = await webhookLogsRes.json();
    assert(webhookLogsData.success === true && webhookLogsData.data?.length > 0, `Inspected ${webhookLogsData.data?.length} webhook deduplication event logs`);

  } catch (err) {
    console.error('Unhandled test failure:', err);
    failed++;
  }

  console.log('\n=================================================');
  console.log(`TOTAL INTEGRATION TESTS: ${passed + failed}`);
  console.log(`PASSED: ${passed}`);
  console.log(`FAILED: ${failed}`);
  console.log('=================================================');

  if (failed > 0) process.exit(1);
}

runTests();

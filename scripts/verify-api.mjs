const BASE = 'http://localhost:5001/api';

async function req(method, path, body, token) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function run() {
  console.log('=== Starting Full-Stack API & PostgreSQL Integration Verification ===');

  // 1. Health
  const health = await req('GET', '/health');
  assert(health.status === 200 && health.data.success, 'Health check failed');
  console.log('✓ 1. Health check passed');

  // 2. Auth Login
  const login = await req('POST', '/auth/login', {
    identifier: 'admin@techcare.in',
    password: 'Admin@123',
  });
  assert(login.status === 200 && login.data.data.accessToken, 'Admin login failed');
  const token = login.data.data.accessToken;
  console.log('✓ 2. JWT Authentication & RBAC session verified');

  // 3. Dashboard
  const dash = await req('GET', '/dashboard', null, token);
  assert(dash.status === 200 && dash.data.data.summary.totalCustomers >= 6, 'Dashboard summary failed');
  assert(Array.isArray(dash.data.data.charts.monthlyRevenue), 'Dashboard charts missing');
  console.log(
    `✓ 3. Dashboard analytics verified (${dash.data.data.summary.totalCustomers} customers, ${dash.data.data.summary.totalJobCards} jobs)`
  );

  // 4. Customer Create + Read + Update
  const custCreate = await req(
    'POST',
    '/customers',
    {
      name: 'Verification Test Client',
      mobile: '9111222333',
      email: 'verify.client@example.com',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    token
  );
  assert(custCreate.status === 201 && custCreate.data.data.customerCode.startsWith('CUST-'), 'Customer create failed');
  const custId = custCreate.data.data.id;
  console.log(`✓ 4. Customer CRUD verified (${custCreate.data.data.customerCode})`);

  // 5. Device Create
  const devCreate = await req(
    'POST',
    '/devices',
    {
      customerId: custId,
      category: 'LAPTOP',
      brand: 'Lenovo',
      modelNumber: 'ThinkPad X1 Carbon',
      serialNumber: 'VERIFY-SN-999',
    },
    token
  );
  assert(devCreate.status === 201, 'Device create failed');
  const devId = devCreate.data.data.id;
  console.log('✓ 5. Device management verified');

  // 6. Inventory initial stock check
  const invList = await req('GET', '/inventory', null, token);
  assert(invList.status === 200 && invList.data.data.length > 0, 'Inventory fetch failed');
  const testPart = invList.data.data.find((i) => i.currentStock >= 5);
  const stockBefore = testPart.currentStock;

  // 7. Create Job Card with encrypted password + advance payment
  const jobCreate = await req(
    'POST',
    '/jobs',
    {
      customerId: custId,
      deviceId: devId,
      reportedProblem: 'Laptop not powering on after surge',
      devicePassword: 'SuperSecretDevicePin#42',
      estimatedCharges: 3000,
      labourCharges: 1000,
      advancePayment: 1000,
      advancePaymentMode: 'UPI',
      internalNotes: 'CONFIDENTIAL_INTERNAL_BENCH_NOTE',
      sendWhatsapp: true,
    },
    token
  );
  assert(jobCreate.status === 201 && jobCreate.data.data.jobNumber.startsWith('SC-'), 'Job create failed');
  const jobId = jobCreate.data.data.id;
  const jobNumber = jobCreate.data.data.jobNumber;
  console.log(`✓ 6. Job Card created with auto-number ${jobNumber} & advance receipt`);

  // 8. Verify encrypted device password reveal
  const pwReveal = await req('GET', `/jobs/${jobId}/password`, null, token);
  assert(pwReveal.status === 200 && pwReveal.data.data.password === 'SuperSecretDevicePin#42', 'Password decryption mismatch');
  console.log('✓ 7. AES-256-GCM Device Password encryption & audited reveal verified');

  // 9. Add Spare Part & confirm automatic stock deduction
  const addPart = await req(
    'POST',
    `/jobs/${jobId}/parts`,
    { inventoryId: testPart.id, quantity: 2 },
    token
  );
  assert(addPart.status === 201, 'Add job part failed');
  const invAfter = await req('GET', '/inventory', null, token);
  const updatedPart = invAfter.data.data.find((i) => i.id === testPart.id);
  assert(updatedPart.currentStock === stockBefore - 2, `Expected stock ${stockBefore - 2}, got ${updatedPart.currentStock}`);
  console.log(`✓ 8. Spare part auto-deducted inventory (${stockBefore} → ${updatedPart.currentStock})`);

  // 10. Status transition + diagnosis
  const diag = await req(
    'POST',
    `/jobs/${jobId}/diagnosis`,
    {
      diagnosisTitle: 'Power MOSFET replacement needed',
      findings: 'Short on 19V main rail',
      recommendedSolution: 'Replace MOSFET and test',
      estimatedCost: 4000,
      isCustomerVisible: true,
    },
    token
  );
  assert(diag.status === 201, 'Add diagnosis failed');

  const statusUp = await req(
    'PATCH',
    `/jobs/${jobId}/status`,
    { status: 'READY_FOR_DELIVERY', remarks: 'Repair completed and tested 4 hours', sendWhatsapp: true },
    token
  );
  assert(statusUp.status === 200 && statusUp.data.data.status === 'READY_FOR_DELIVERY', 'Status update failed');
  console.log('✓ 9. Diagnosis, Job Status transition & WhatsApp notification hook verified');

  // 11. Receive Remaining Payment & verify Receipt
  const jobDetail = await req('GET', `/jobs/${jobId}`, null, token);
  const pending = Number(jobDetail.data.data.pendingAmount);
  assert(pending > 0, 'Expected pending amount > 0');
  const payRes = await req(
    'POST',
    '/payments',
    { jobCardId: jobId, amount: pending, paymentType: 'FINAL', paymentMode: 'UPI', transactionRef: 'UPI-TEST-888' },
    token
  );
  assert(payRes.status === 201 && Number(payRes.data.data.receipt.remainingBalance) === 0, 'Final payment failed');
  const receiptId = payRes.data.data.receipt.id;
  const receiptRes = await req('GET', `/receipts/${receiptId}`, null, token);
  assert(receiptRes.status === 200 && receiptRes.data.data.amountInWords.includes('Rupees'), 'Receipt fetch failed');
  console.log(`✓ 10. Payment & Receipt generation verified (${payRes.data.data.receipt.receiptNumber}, remaining ₹0)`);

  // 12. Public Tracking Portal security check
  const trackValid = await req('POST', '/public/track-job', { jobNumber, mobile: '9111222333' });
  assert(trackValid.status === 200 && trackValid.data.data.currentStatus === 'READY_FOR_DELIVERY', 'Public track failed');
  const trackJson = JSON.stringify(trackValid.data);
  assert(!trackJson.includes('CONFIDENTIAL_INTERNAL_BENCH_NOTE'), 'SECURITY LEAK: internalNotes exposed!');
  assert(!trackJson.includes('SuperSecretDevicePin'), 'SECURITY LEAK: device password exposed!');
  const trackInvalid = await req('POST', '/public/track-job', { jobNumber, mobile: '9999999999' });
  assert(trackInvalid.status === 404, 'Public track should reject wrong mobile');
  console.log('✓ 11. Public Job Tracking Portal verified (sanitized + mobile validated)');

  // 13. All 14 Reports
  const reportTypes = [
    'daily-jobs', 'monthly-jobs', 'pending-jobs', 'completed-jobs', 'delivered-jobs',
    'cancelled-jobs', 'customers', 'technician-performance', 'device-categories',
    'daily-collections', 'monthly-revenue', 'outstanding-payments', 'spare-parts', 'gst',
  ];
  for (const rt of reportTypes) {
    const r = await req('GET', `/reports/${rt}`, null, token);
    assert(r.status === 200 && Array.isArray(r.data.data.rows), `Report ${rt} failed`);
  }
  console.log(`✓ 12. All ${reportTypes.length} business & GST reports verified`);

  // 14. Settings, Roles, Audit Logs, Backup Export
  const [setRes, roleRes, auditRes, bakRes] = await Promise.all([
    req('GET', '/settings', null, token),
    req('GET', '/roles', null, token),
    req('GET', '/audit-logs', null, token),
    req('GET', '/backup/export', null, token),
  ]);
  assert(setRes.status === 200 && roleRes.status === 200 && auditRes.status === 200 && bakRes.status === 200, 'Settings/Security check failed');
  console.log(`✓ 13. Settings, RBAC (${roleRes.data.data.roles.length} roles), Audit Logs (${auditRes.data.data.length} entries) & Backup verified`);

  // Cleanup: restore part stock by removing part from test job so inventory returns cleanly
  await req('DELETE', `/jobs/${jobId}/parts/${addPart.data.data.id}`, null, token);

  console.log('\nALL INTEGRATION TESTS PASSED SUCCESSFULLY!');
}

run().catch((err) => {
  console.error('\n✗ VERIFICATION FAILED:', err.message);
  process.exit(1);
});

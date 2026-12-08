import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  canCustomerCancel,
  canCustomerEdit,
  canStaffCancel,
  toCustomerView,
} from '@/lib/direct-to-factory/order-rules';
import type { FactoryOrderRecord } from '@/lib/direct-to-factory/types';

function order(overrides: Partial<FactoryOrderRecord> = {}): FactoryOrderRecord {
  return {
    id: 'order-1',
    user_id: 'user-1',
    customer_name: 'ลูกค้า ทดสอบ',
    delivery_date: '2026-11-12',
    factory_id: 'f1',
    factory_name: 'Prime',
    product_id: 'p1',
    product_name: 'สแตนเลส SUS 201',
    license_plate: '1กข 1234',
    customer_note: null,
    offer_id: 'offer-1',
    agent_id: 'agent-2',
    agent_name: '2',
    price: '9.73',
    po_number: 'PO-777',
    delivery_note_number: 'DN-555',
    form_file_path: '/direct-to-factory/form.pdf',
    form_file_name: 'form.pdf',
    form_mime_type: 'application/pdf',
    confirmed_date: null,
    delivery_time: null,
    confirmed_factory_id: null,
    confirmed_factory_name: null,
    confirmed_product_id: null,
    confirmed_product_name: null,
    staff_note: null,
    status: 'customer_submitted',
    cancelled_at: null,
    created_at: '2026-11-11T05:00:00.000Z',
    updated_at: '2026-11-11T05:00:00.000Z',
    ...overrides,
  };
}

describe('order statuses', () => {
  it('has a Thai label for every status from the form', () => {
    expect(ORDER_STATUSES).toEqual(['customer_submitted', 'pending', 'updated', 'completed', 'cancelled']);
    expect(ORDER_STATUS_LABELS).toEqual({
      customer_submitted: 'ลูกค้าแจ้ง',
      pending: 'รอดำเนินการ',
      updated: 'อัพเดทข้อมูล',
      completed: 'จบรายการ',
      cancelled: 'ยกเลิก',
    });
  });
});

describe('canCustomerEdit', () => {
  it('allows editing a new order that staff has not confirmed', () => {
    expect(canCustomerEdit(order())).toBe(true);
    expect(canCustomerEdit(order({ status: 'pending' }))).toBe(true);
  });

  it('locks the order once staff confirms a date', () => {
    expect(canCustomerEdit(order({ confirmed_date: '2026-11-13' }))).toBe(false);
  });

  it('locks cancelled and completed orders', () => {
    expect(canCustomerEdit(order({ status: 'cancelled' }))).toBe(false);
    expect(canCustomerEdit(order({ status: 'completed' }))).toBe(false);
  });
});

describe('cancelling an order', () => {
  it('lets the customer cancel only an untouched submission', () => {
    expect(canCustomerCancel(order())).toBe(true);
    expect(canCustomerCancel(order({ status: 'pending' }))).toBe(false);
    expect(canCustomerCancel(order({ confirmed_date: '2026-11-13' }))).toBe(false);
    expect(canCustomerCancel(order({ status: 'completed' }))).toBe(false);
  });

  it('lets only an admin cancel after staff has started processing', () => {
    const processed = order({ status: 'pending' });
    expect(canStaffCancel('admin', processed)).toBe(true);
    expect(canStaffCancel('admin', order({ status: 'completed', confirmed_date: '2026-11-13' }))).toBe(true);
    expect(canStaffCancel('operator', processed)).toBe(false);
    expect(canStaffCancel('operator', order({ confirmed_date: '2026-11-13' }))).toBe(false);
  });

  it('lets an operator cancel before anyone processes the order', () => {
    expect(canStaffCancel('operator', order())).toBe(true);
    expect(canStaffCancel('admin', order({ status: 'cancelled' }))).toBe(false);
  });
});

describe('toCustomerView', () => {
  it('never exposes price, agent or offer internals', () => {
    const view = toCustomerView(order(), []);
    const keys = Object.keys(view);

    for (const hidden of ['price', 'agent_id', 'agent_name', 'offer_id', 'form_file_path']) {
      expect(keys).not.toContain(hidden);
    }
    expect(JSON.stringify(view)).not.toContain('9.73');
  });

  it('passes PO and delivery note numbers through, including when they are empty', () => {
    const view = toCustomerView(order(), []);
    expect(view.po_number).toBe('PO-777');
    expect(view.delivery_note_number).toBe('DN-555');

    const empty = toCustomerView(order({ po_number: null, delivery_note_number: null }), []);
    expect(empty.po_number).toBeNull();
    expect(empty.delivery_note_number).toBeNull();
    expect(JSON.stringify(empty)).not.toContain('9.73');
  });

  it('keeps what the customer entered, the form file name and the edit flag', () => {
    const view = toCustomerView(order(), []);

    expect(view).toMatchObject({
      id: 'order-1',
      delivery_date: '2026-11-12',
      factory_name: 'Prime',
      product_name: 'สแตนเลส SUS 201',
      license_plate: '1กข 1234',
      form_file_name: 'form.pdf',
      has_form_file: true,
      status: 'customer_submitted',
      status_label: 'ลูกค้าแจ้ง',
      can_edit: true,
      can_cancel: true,
    });
  });

  it('shows staff confirmation fields and files without their storage paths', () => {
    const view = toCustomerView(
      order({ confirmed_date: '2026-11-13', delivery_time: '08:30', staff_note: 'เข้าประตู 2', status: 'updated' }),
      [{ id: 'file-1', kind: 'delivery_note', file_name: 'ใบนำส่ง.pdf', file_path: '/direct-to-factory/x.pdf', mime_type: 'application/pdf', file_size: 100, created_at: '2026-11-11T06:00:00.000Z' }]
    );

    expect(view).toMatchObject({ confirmed_date: '2026-11-13', delivery_time: '08:30', staff_note: 'เข้าประตู 2', can_edit: false, can_cancel: false });
    expect(view.files).toEqual([{ id: 'file-1', kind: 'delivery_note', file_name: 'ใบนำส่ง.pdf', created_at: '2026-11-11T06:00:00.000Z' }]);
  });
});

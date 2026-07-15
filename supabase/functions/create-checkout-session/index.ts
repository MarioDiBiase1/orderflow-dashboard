import { withSupabase } from 'npm:@supabase/server@^1'
import Stripe from 'npm:stripe@^22'

type CheckoutRequest = {
  orderId?: string
}

type CheckoutOrderItem = {
  product_name: string
  quantity: number
  unit_price: number
}

type CheckoutOrder = {
  id: string
  order_number: number
  customer_id: string
  status: string
  payment_status: string
  total_amount: number
  items: CheckoutOrderItem[]
}

function formatOrderNumber(orderNumber: number) {
  return `ORD-${String(orderNumber).padStart(6, '0')}`
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message
  }

  return 'Si è verificato un errore imprevisto.'
}

export default {
  fetch: withSupabase(
    { auth: 'user' },

    async (request, context) => {
      try {
        if (request.method !== 'POST') {
          return Response.json(
            {
              error: 'Metodo non consentito.',
            },
            {
              status: 405,
            },
          )
        }

        const stripeSecretKey = Deno.env.get(
          'STRIPE_SECRET_KEY',
        )

        const appUrl = Deno.env.get('APP_URL')

        if (!stripeSecretKey) {
          return Response.json(
            {
              error:
                'Secret STRIPE_SECRET_KEY non configurato.',
            },
            {
              status: 500,
            },
          )
        }

        if (!appUrl) {
          return Response.json(
            {
              error: 'Secret APP_URL non configurato.',
            },
            {
              status: 500,
            },
          )
        }

        let requestBody: CheckoutRequest

        try {
          requestBody =
            (await request.json()) as CheckoutRequest
        } catch {
          return Response.json(
            {
              error: 'Corpo della richiesta non valido.',
            },
            {
              status: 400,
            },
          )
        }

        const orderId = requestBody.orderId?.trim()

        if (!orderId) {
          return Response.json(
            {
              error: 'Identificativo ordine mancante.',
            },
            {
              status: 400,
            },
          )
        }

        const { data: order, error: orderError } =
          await context.supabase
            .from('orders')
            .select(
              `
                id,
                order_number,
                customer_id,
                status,
                payment_status,
                total_amount,
                items:order_items (
                  product_name,
                  quantity,
                  unit_price
                )
              `,
            )
            .eq('id', orderId)
            .single()
            .overrideTypes<
              CheckoutOrder,
              { merge: false }
            >()

        if (orderError || !order) {
          return Response.json(
            {
              error:
                'Ordine inesistente o non accessibile.',
            },
            {
              status: 404,
            },
          )
        }

        if (
          order.status !== 'CONFIRMED' &&
          order.status !== 'PROCESSING'
        ) {
          return Response.json(
            {
              error:
                'L’ordine deve essere confermato prima del pagamento.',
            },
            {
              status: 400,
            },
          )
        }

        if (order.payment_status !== 'PENDING') {
          return Response.json(
            {
              error:
                'Questo ordine non è disponibile per il pagamento.',
            },
            {
              status: 400,
            },
          )
        }

        if (!order.items || order.items.length === 0) {
          return Response.json(
            {
              error:
                'L’ordine non contiene prodotti.',
            },
            {
              status: 400,
            },
          )
        }

        const { data: customer, error: customerError } =
          await context.supabase
            .from('customers')
            .select('email')
            .eq('id', order.customer_id)
            .single()

        if (customerError || !customer) {
          return Response.json(
            {
              error:
                'Cliente dell’ordine non disponibile.',
            },
            {
              status: 404,
            },
          )
        }

        const lineItems = order.items.map((item) => {
          const unitAmount = Math.round(
            Number(item.unit_price) * 100,
          )

          if (
            !Number.isInteger(unitAmount) ||
            unitAmount < 0
          ) {
            throw new Error(
              `Prezzo non valido per “${item.product_name}”.`,
            )
          }

          if (
            !Number.isInteger(item.quantity) ||
            item.quantity <= 0
          ) {
            throw new Error(
              `Quantità non valida per “${item.product_name}”.`,
            )
          }

          return {
            quantity: item.quantity,

            price_data: {
              currency: 'eur',

              unit_amount: unitAmount,

              product_data: {
                name: item.product_name,
              },
            },
          }
        })

        const stripe = new Stripe(stripeSecretKey)

        const orderCode = formatOrderNumber(
          order.order_number,
        )

        const checkoutSession =
          await stripe.checkout.sessions.create({
            mode: 'payment',

            client_reference_id: order.id,

            customer_email: customer.email,

            line_items: lineItems,

            success_url:
              `${appUrl}/orders` +
              '?checkout=success' +
              '&session_id={CHECKOUT_SESSION_ID}',

            cancel_url:
              `${appUrl}/orders?checkout=cancelled`,

            metadata: {
              order_id: order.id,
              order_number: orderCode,
            },

            payment_intent_data: {
              metadata: {
                order_id: order.id,
                order_number: orderCode,
              },
            },
          })

        if (!checkoutSession.url) {
          return Response.json(
            {
              error:
                'Stripe non ha restituito l’indirizzo del pagamento.',
            },
            {
              status: 502,
            },
          )
        }

        return Response.json({
          url: checkoutSession.url,
          sessionId: checkoutSession.id,
        })
      } catch (error) {
        console.error(
          'Errore create-checkout-session:',
          error,
        )

        return Response.json(
          {
            error: getErrorMessage(error),
          },
          {
            status: 500,
          },
        )
      }
    },
  ),
}
import Stripe from 'npm:stripe@^22'
import { withSupabase } from 'npm:@supabase/server@^1'

type PaymentOrder = {
  id: string
  total_amount: number
  payment_status: string
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message
  }

  return 'Errore imprevisto durante la gestione del webhook.'
}

export default {
  fetch: withSupabase(
    {
      auth: 'none',
    },

    async (request, context) => {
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

      const webhookSecret = Deno.env.get(
        'STRIPE_WEBHOOK_SECRET',
      )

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

      if (!webhookSecret) {
        return Response.json(
          {
            error:
              'Secret STRIPE_WEBHOOK_SECRET non configurato.',
          },
          {
            status: 500,
          },
        )
      }

      const signature = request.headers.get(
        'Stripe-Signature',
      )

      if (!signature) {
        return Response.json(
          {
            error: 'Firma Stripe mancante.',
          },
          {
            status: 400,
          },
        )
      }

      /*
       * La verifica Stripe richiede il corpo originale
       * della richiesta. Non usare request.json() qui.
       */
      const rawBody = await request.text()

      const stripe = new Stripe(stripeSecretKey)

      const cryptoProvider =
        Stripe.createSubtleCryptoProvider()

      let event: Stripe.Event

      try {
        event =
          await stripe.webhooks.constructEventAsync(
            rawBody,
            signature,
            webhookSecret,
            undefined,
            cryptoProvider,
          )
      } catch (error) {
        console.error(
          'Firma webhook Stripe non valida:',
          error,
        )

        return Response.json(
          {
            error: 'Firma webhook non valida.',
          },
          {
            status: 400,
          },
        )
      }

      try {
        if (
          event.type ===
            'checkout.session.completed' ||
          event.type ===
            'checkout.session.async_payment_succeeded'
        ) {
          const session =
            event.data.object as Stripe.Checkout.Session

          /*
           * Alcuni metodi di pagamento sono asincroni:
           * checkout.session.completed potrebbe arrivare
           * prima che il pagamento risulti effettivamente
           * pagato.
           */
          if (session.payment_status !== 'paid') {
            return Response.json({
              received: true,
              processed: false,
              reason: 'Pagamento non ancora completato.',
            })
          }

          const orderId =
            session.metadata?.order_id ??
            session.client_reference_id

          if (!orderId) {
            console.error(
              'Evento Stripe senza order_id:',
              event.id,
            )

            return Response.json({
              received: true,
              processed: false,
              reason: 'Identificativo ordine mancante.',
            })
          }

          const { data: order, error: orderError } =
            await context.supabaseAdmin
              .from('orders')
              .select(
                `
                  id,
                  total_amount,
                  payment_status
                `,
              )
              .eq('id', orderId)
              .single()
              .overrideTypes<
                PaymentOrder,
                { merge: false }
              >()

          if (orderError || !order) {
            console.error(
              'Ordine non trovato per evento Stripe:',
              event.id,
              orderError,
            )

            return Response.json(
              {
                error: 'Ordine non trovato.',
              },
              {
                status: 500,
              },
            )
          }

          /*
           * Stripe lavora in centesimi.
           * 900,00 euro diventano 90000.
           */
          const expectedAmount = Math.round(
            Number(order.total_amount) * 100,
          )

          if (
            session.amount_total !== expectedAmount ||
            session.currency !== 'eur'
          ) {
            console.error(
              'Importo Stripe non corrispondente:',
              {
                eventId: event.id,
                orderId,
                expectedAmount,
                receivedAmount:
                  session.amount_total,
                currency: session.currency,
              },
            )

            return Response.json(
              {
                error:
                  'Importo o valuta non corrispondenti.',
              },
              {
                status: 400,
              },
            )
          }

          /*
           * Se Stripe reinvia lo stesso evento,
           * l’ordine già pagato non viene modificato
           * una seconda volta.
           */
          if (order.payment_status === 'PAID') {
            return Response.json({
              received: true,
              processed: false,
              duplicate: true,
            })
          }

          const paidAt = new Date(
            event.created * 1000,
          ).toISOString()

          const { error: updateError } =
            await context.supabaseAdmin
              .from('orders')
              .update({
                payment_status: 'PAID',
                stripe_checkout_session_id:
                  session.id,
                paid_at: paidAt,
              })
              .eq('id', orderId)
              .eq('payment_status', 'PENDING')

          if (updateError) {
            throw updateError
          }

          console.log(
            `Ordine ${orderId} segnato come PAID.`,
          )

          return Response.json({
            received: true,
            processed: true,
            orderId,
          })
        }

        if (
          event.type ===
          'checkout.session.async_payment_failed'
        ) {
          const session =
            event.data.object as Stripe.Checkout.Session

          const orderId =
            session.metadata?.order_id ??
            session.client_reference_id

          if (orderId) {
            const { error } =
              await context.supabaseAdmin
                .from('orders')
                .update({
                  payment_status: 'FAILED',
                  stripe_checkout_session_id:
                    session.id,
                })
                .eq('id', orderId)
                .eq('payment_status', 'PENDING')

            if (error) {
              throw error
            }
          }

          return Response.json({
            received: true,
            processed: true,
          })
        }

        return Response.json({
          received: true,
          processed: false,
          ignoredEvent: event.type,
        })
      } catch (error) {
        console.error(
          'Errore durante la gestione del webhook:',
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
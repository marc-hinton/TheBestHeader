/*
 * Seat add-on purchase flow.
 *
 * Handles the mid-cycle "buy extra seats" checkout for account owners.
 * The page collects the desired seat quantity, shows the prorated total
 * for the remainder of the current billing cycle, then hands off to
 * Stripe Checkout to actually collect payment.
 *
 * The backend is expected to expose POST /api/billing/seats/checkout-session
 * which creates a Stripe Checkout Session (mode=payment, prorated line
 * item) and returns { id: "cs_..." }.
 */
(function () {
    "use strict";

    // Public (publishable) key — safe to ship in the client bundle.
    var STRIPE_PUBLISHABLE_KEY = "pk_live_replace_me";
    var CHECKOUT_ENDPOINT = "/api/billing/seats/checkout-session";

    // Pricing / cycle info would normally be injected from the server
    // when rendering this page. Defaults match the copy in seats.html.
    var UNIT_PRICE_CENTS = 1000; // $10.00 per seat / month
    var DAYS_REMAINING = 15;
    var DAYS_IN_CYCLE = 30;

    var form = document.getElementById("seat-purchase-form");
    var qtyInput = document.getElementById("seat-quantity");
    var totalEl = document.getElementById("seat-prorated-total");
    var button = document.getElementById("seat-checkout-button");
    var errorEl = document.getElementById("seat-error");

    if (!form || !qtyInput) {
        return;
    }

    function formatUsd(cents) {
        return "$" + (cents / 100).toFixed(2);
    }

    // Prorated charge = unit price * (days remaining / days in cycle) * qty
    function proratedTotalCents(quantity) {
        var q = Math.max(0, parseInt(quantity, 10) || 0);
        var ratio = DAYS_REMAINING / DAYS_IN_CYCLE;
        return Math.round(UNIT_PRICE_CENTS * ratio * q);
    }

    function refreshTotal() {
        totalEl.textContent = formatUsd(proratedTotalCents(qtyInput.value));
    }

    function showError(message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
    }

    function clearError() {
        errorEl.textContent = "";
        errorEl.hidden = true;
    }

    qtyInput.addEventListener("input", refreshTotal);
    refreshTotal();

    form.addEventListener("submit", function (event) {
        event.preventDefault();
        clearError();

        var quantity = parseInt(qtyInput.value, 10);
        if (!quantity || quantity < 1) {
            showError("Please choose at least one seat to add.");
            return;
        }

        if (typeof window.Stripe !== "function") {
            showError("Payment provider failed to load. Please try again.");
            return;
        }

        button.disabled = true;
        button.textContent = "Redirecting…";

        var stripe = window.Stripe(STRIPE_PUBLISHABLE_KEY);

        fetch(CHECKOUT_ENDPOINT, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ quantity: quantity })
        })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error("Unable to start checkout (HTTP " + response.status + ")");
                }
                return response.json();
            })
            .then(function (session) {
                if (!session || !session.id) {
                    throw new Error("Checkout session missing id.");
                }
                return stripe.redirectToCheckout({ sessionId: session.id });
            })
            .then(function (result) {
                if (result && result.error) {
                    throw new Error(result.error.message || "Stripe redirect failed.");
                }
            })
            .catch(function (err) {
                showError(err.message || "Something went wrong. Please try again.");
                button.disabled = false;
                button.textContent = "Checkout with Stripe";
            });
    });
})();

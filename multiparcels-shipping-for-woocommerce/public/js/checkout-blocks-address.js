/* MultiParcels: Checkout Blocks pickup address visibility + courier validation. */
(function () {
    'use strict';
    if (!window.mpBlocksAddress || !window.multiparcels) return;

    const settings = window.mpBlocksAddress;
    const ratesCache = new Map();
    const cartStore = window.wc && window.wc.wcBlocksData
        ? window.wc.wcBlocksData.cartStore : 'wc/store/cart';
    let previousSelection = null;
    let selectionVersion = 0;

    function selectedRates() {
        // Read the actual selected Checkout Blocks radios first. The selected
        // rate in the cart store may lag behind while WooCommerce updates it.
        const radios = Array.from(document.querySelectorAll(
            '.wc-block-components-shipping-rates-control__package input[type="radio"]:checked'
        ));
        if (radios.length) return radios.map(input => input.value).filter(Boolean);

        if (!window.wp || !wp.data) return [];
        const cart = wp.data.select(cartStore);
        if (!cart || typeof cart.getShippingRates !== 'function') return [];
        return (cart.getShippingRates() || []).map(pkg => {
            const chosen = (pkg.shipping_rates || []).find(rate => rate.selected);
            return chosen ? chosen.rate_id : null;
        }).filter(Boolean);
    }

    function isCollection(rateId) {
        const method = String(rateId).split(':')[0];
        if (method === 'local_pickup') {
            return Promise.resolve(!!settings.hideLocalPickup);
        }
        if (!settings.hidePickups || !method.startsWith('multiparcels_')) {
            return Promise.resolve(false);
        }
        if (!window.multiparcels.ajax_url || !window.multiparcels.nonce) {
            return Promise.resolve(false);
        }
        if (!ratesCache.has(rateId)) {
            const params = new URLSearchParams({
                action: 'checkout_blocks_hide_inputs_for_terminal',
                selected_value: rateId,
                nonce: window.multiparcels.nonce
            });
            const request = fetch(window.multiparcels.ajax_url, {
                method: 'POST', credentials: 'same-origin', body: params
            }).then(r => r.ok ? r.text() : '0')
                .then(text => text.trim() === '1')
                .catch(() => false);
            ratesCache.set(rateId, request);
        }
        return ratesCache.get(rateId);
    }

    function allCollection(rates) {
        if (!rates.length) return Promise.resolve(false);
        return Promise.all(rates.map(isCollection)).then(results => results.every(Boolean));
    }

    function syncVisibility() {
        const rates = selectedRates();
        const signature = JSON.stringify(rates);
        if (signature === previousSelection) return;
        previousSelection = signature;
        const version = ++selectionVersion;
        // Until the shipping rate is confirmed, show the address fields.
        document.body.classList.remove('mp-blocks-hide-pickup-address');
        allCollection(rates).then(hide => {
            if (version === selectionVersion) {
                document.body.classList.toggle('mp-blocks-hide-pickup-address', hide);
            }
        });
    }

    function validateAddress(address) {
        if (!address || !address.country) return false;
        const required = settings.requiredByCountry[address.country] ||
            ['address_1', 'city', 'postcode'];
        return required.every(field => String(address[field] || '').trim() !== '');
    }

    // The checkout form can be re-rendered and a shipping method changed
    // without a full page reload. Never remove React-managed field elements.
    document.addEventListener('change', event => {
        if (event.target.matches(
            '.wc-block-components-shipping-rates-control__package input[type="radio"]'
        )) syncVisibility();
    }, true);

    if (window.wp && wp.data) {
        wp.data.subscribe(syncVisibility, cartStore);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncVisibility, { once: true });
    } else {
        syncVisibility();
    }

    if (window.wc && wc.blocksCheckoutEvents &&
        typeof wc.blocksCheckoutEvents.onCheckoutValidation === 'function' &&
        window.wp && wp.data) {
        wc.blocksCheckoutEvents.onCheckoutValidation(async function () {
            const rates = selectedRates();
            if (await allCollection(rates)) return true;
            if (!rates.length) return true; // WooCommerce handles missing selection.
            const cart = wp.data.select(cartStore);
            if (!cart) return true;
            if (typeof cart.getNeedsShipping === 'function' && !cart.getNeedsShipping()) {
                return true;
            }
            const customer = cart.getCustomerData ? cart.getCustomerData() : null;
            const checkout = wp.data.select('wc/store/checkout');
            const sameBilling = checkout && typeof checkout.getUseShippingAsBilling === 'function'
                ? checkout.getUseShippingAsBilling() : false;
            if (customer && validateAddress(customer.shippingAddress) &&
                (sameBilling || validateAddress(customer.billingAddress))) {
                return true;
            }
            return { errorMessage: settings.errorMessage };
        });
    }
})();

// Main JavaScript file for the website

let BRAND_MAP = {};

// DOM Elements
let brandsGrid = null;
let materialsGrid = null;

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', async function() {
    console.log('Website initialized');
    
    // Get DOM elements
    brandsGrid = document.getElementById('brandsGrid');
    materialsGrid = document.getElementById('materialsGrid');

    // Update cart count (always run)
    updateCartCount();

    // Only run Supabase loading for index page
    if (window.location.pathname.includes('index.html') || window.location.pathname === '/') {
        // Load Supabase first, then load content
        if (typeof ensureSupabase !== 'undefined') {
            ensureSupabase(async () => {
                console.log('Supabase loaded, loading brands...');
                await loadBrands();
                await loadMaterials();
            });
        } else {
            // Fallback: try to load brands/materials without ensureSupabase
            console.warn('ensureSupabase not found, attempting direct loading');
            await loadBrands();
            await loadMaterials();
        }
    }
});

// Add smooth scroll to sections
document.addEventListener('DOMContentLoaded', () => {
    // Force-smooth-scroll helper (uses rAF to bypass browser reduced-motion)
    function forceSmoothScrollTo(targetY, duration = 800) {
        const startY = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
        const diff = targetY - startY;
        if (diff === 0) return;
        const startTime = performance.now();

        const ease = t => 0.5 * (1 - Math.cos(Math.PI * t)); // easeInOut

        function step(now) {
            const elapsed = Math.min(1, (now - startTime) / duration);
            const eased = ease(elapsed);
            window.scrollTo(0, Math.round(startY + diff * eased));
            if (elapsed < 1) requestAnimationFrame(step);
        }

        requestAnimationFrame(step);
    }

    // Smooth scroll for hero buttons
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function(e) {
            const targetId = this.getAttribute('href');
            if (!targetId || targetId === '#') return;

            const targetElement = document.querySelector(targetId);
            if (!targetElement) return;

            e.preventDefault();

            // Prefer GSAP ScrollTo plugin if available; otherwise fallback to native
            try {
                const hasScrollToPlugin = (typeof ScrollToPlugin !== 'undefined')
                    || (typeof gsap !== 'undefined' && gsap.plugins && gsap.plugins.ScrollToPlugin)
                    || (typeof gsap !== 'undefined' && gsap.core && gsap.core.plugins && gsap.core.plugins.ScrollToPlugin);

                if (hasScrollToPlugin && typeof gsap !== 'undefined' && typeof gsap.to === 'function') {
                    gsap.to(window, {
                        duration: 1,
                        scrollTo: {
                            y: targetElement,
                            offsetY: 80
                        },
                        ease: "power2.inOut"
                    });
                    return;
                }
            } catch (err) {
                // ignore and fallback to native
            }

            // Fallback: native smooth scroll with offset
            const y = targetElement.getBoundingClientRect().top + window.pageYOffset - 80;
            // Use forced JS-based smooth scroll to bypass browser reduced-motion
            try {
                forceSmoothScrollTo(y, 800);
            } catch (err) {
                // last-resort: native call
                window.scrollTo({ top: y, behavior: 'smooth' });
            }
        });
    });
});


// Add error display function
function showErrorMessage(message) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'global-error';
    errorDiv.innerHTML = `
        <div class="error-content">
            <i class="fas fa-exclamation-triangle"></i>
            <span>${message}</span>
            <button onclick="this.parentElement.parentElement.remove()" class="error-close">
                <i class="fas fa-times"></i>
            </button>
        </div>
    `;
    
    errorDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: #c62828;
        color: white;
        padding: 15px 25px;
        border-radius: 8px;
        z-index: 10000;
        animation: fadeInUp 0.3s ease;
        max-width: 400px;
        box-shadow: 0 5px 20px rgba(198, 40, 40, 0.3);
    `;
    
    document.body.appendChild(errorDiv);
    
    // Auto remove after 5 seconds
    setTimeout(() => {
        if (errorDiv.parentNode) {
            errorDiv.remove();
        }
    }, 5000);
}

// Helper to run queries with a UI timeout fallback (used when supabaseCallWithTimeout is not available)
async function runWithTimeoutUi(promiseFactory, container, timeoutMs = 7000) {
    const timeoutId = setTimeout(() => {
        try {
            if (container && container.innerHTML && container.innerHTML.toLowerCase().includes('loading')) {
                container.innerHTML = `<div class="loading">Still loading… please refresh or <button onclick="location.reload()">Retry</button></div>`;
            }
        } catch (e) {
            // ignore
        }
    }, timeoutMs);

    try {
        if (window.supabaseCallWithTimeout) {
            const res = await window.supabaseCallWithTimeout(promiseFactory, container ? container.id : null, timeoutMs);
            clearTimeout(timeoutId);
            return res;
        }

        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs));
        const res = await Promise.race([promiseFactory(), timeoutPromise]);
        clearTimeout(timeoutId);
        return res;
    } catch (err) {
        clearTimeout(timeoutId);
        throw err;
    }
}

// Add to script.js - Helper function to refresh animations after dynamic content
function refreshPageAnimations() {
    if (window.gsapAnimations && typeof window.gsapAnimations.refreshAnimations === 'function') {
        window.gsapAnimations.refreshAnimations();
    }

    if (typeof ScrollTrigger !== 'undefined' && typeof ScrollTrigger.refresh === 'function') {
        ScrollTrigger.refresh();
    }
}

// Equalize heights of material cards per row
function equalizeMaterialCards() {
    try {
        const grid = document.getElementById('materialsGrid');
        if (!grid) return;

        const rows = grid.querySelectorAll('.materials-row-inner');
        rows.forEach(row => {
            let maxHeight = 0;
            const cards = Array.from(row.querySelectorAll('.material-card'));
            if (!cards.length) return;

            // Reset any inline heights first
            cards.forEach(card => card.style.height = 'auto');

            // Measure
            cards.forEach(card => {
                const h = card.offsetHeight;
                if (h > maxHeight) maxHeight = h;
            });

            // Apply
            cards.forEach(card => card.style.height = maxHeight + 'px');
        });
    } catch (err) {
        console.warn('equalizeMaterialCards error', err);
    }
}

// Load all brands from Supabase
async function loadBrands() {
    try {
        console.log('Loading brands from Supabase...');
        
        if (!window.supabaseClient) {
            console.error('Supabase client not available');
            return;
        }
        
        // Show loading state
        if (brandsGrid) {
            brandsGrid.innerHTML = `<div class="loading">Loading brands...</div>`;
        }

        // Fetch brands from Supabase with timeout and UI fallback
        const res = await runWithTimeoutUi(() => window.supabaseClient.from('brands').select('*').order('name'), brandsGrid, 7000);
        const brands = res && res.data ? res.data : [];

        console.log('Brands loaded:', brands);

        // Build brand map for other pages
        BRAND_MAP = {};
        if (brands && brands.length > 0) {
            brands.forEach(brand => {
                BRAND_MAP[brand.id] = brand.name;
            });
        }

        // Clear loading state and render
        if (brandsGrid) {
            brandsGrid.innerHTML = '';

            if (brands && brands.length > 0) {
                brands.forEach(brand => {
                    const brandCard = createBrandCard(brand);
                    brandsGrid.appendChild(brandCard);
                });

                // REFRESH ANIMATIONS AFTER CARDS ARE ADDED
                setTimeout(() => {
                    refreshPageAnimations();
                    if (typeof ScrollTrigger !== 'undefined') ScrollTrigger.refresh();
                }, 100);
            } else {
                brandsGrid.innerHTML = `<div class="loading">No brands found. Please add brands in Supabase.</div>`;
            }
        }
        
    } catch (error) {
        console.error('Error loading brands:', error);
        if (brandsGrid) {
            brandsGrid.innerHTML = `<div class="loading error">Error loading brands. Please try again later.</div>`;
        }
    }
}

// Create a brand card element
function createBrandCard(brand) {
    console.log('Creating brand card:', brand.name, 'with ID:', brand.id);
    
    const card = document.createElement('a');
    card.href = `brand.html?id=${brand.id}`;
    card.className = 'brand-card will-animate';
    
    card.innerHTML = `
        <img src="${brand.logo_url || 'https://images.unsplash.com/photo-1581094794329-c8112a89af12?w=400&h=200&fit=crop'}" 
             alt="${brand.name}" 
             class="brand-image">
        <div class="brand-info">
            <h3 class="brand-name">${brand.name}</h3>
            <p class="brand-description">${brand.description || 'Professional paint products'}</p>
            <div class="view-products">
                View Products <i class="fas fa-arrow-right"></i>
            </div>
        </div>
    `;
    
    // Add click event listener for debugging
    card.addEventListener('click', function(e) {
        console.log('Brand card clicked:', brand.name);
        console.log('Link URL:', this.href);
    });
    
    return card;
}

// Load all materials from Supabase
async function loadMaterials() {
    try {
        console.log('Loading materials from Supabase...');
        
        if (!window.supabaseClient) {
            console.error('Supabase client not available');
            return;
        }
        
        // Show loading state
        if (materialsGrid) {
            materialsGrid.innerHTML = `<div class="loading">Loading materials...</div>`;
        }

        // Fetch materials from Supabase with timeout and UI fallback
        const res = await runWithTimeoutUi(() => window.supabaseClient.from('materials').select('*').order('name'), materialsGrid, 7000);
        const materials = res && res.data ? res.data : [];

        console.log('Materials loaded:', materials);

        // Clear loading state and render
        if (materialsGrid) {
            materialsGrid.innerHTML = '';

            if (materials && materials.length > 0) {
              // Clear before rendering
              materialsGrid.innerHTML = '';

              // If the horizontal scroll track exists (index/home), render horizontally
              const scrollTrack = document.getElementById('materialsScrollTrack');
              if (scrollTrack) {
                  scrollTrack.innerHTML = '';
                  materials.forEach(material => {
                      const card = createMaterialCard(material);
                      card.classList.add('horizontal', 'will-animate');
                      scrollTrack.appendChild(card);
                  });

                  // Refresh animations and initialize the scroller if available
                  setTimeout(() => {
                      refreshPageAnimations();
                      if (typeof ScrollTrigger !== 'undefined') ScrollTrigger.refresh();
                      if (window.materialScroller && typeof window.materialScroller.calculateVisibleCards === 'function') {
                          window.materialScroller.calculateVisibleCards();
                          window.materialScroller.updateControls();
                          window.materialScroller.updateIndicatorDots();
                      }
                  }, 120);

                  return; // done
              }

              // Fallback: Group into rows of 7 (for legacy pages)
              for (let i = 0; i < materials.length; i += 7) {
                const group = materials.slice(i, i + 7);

                const row = document.createElement('div');
                row.className = 'materials-row';

                const leftArrow = document.createElement('button');
                leftArrow.className = 'row-arrow left';
                leftArrow.innerHTML = '‹';
                leftArrow.disabled = true;

                const rightArrow = document.createElement('button');
                rightArrow.className = 'row-arrow right';
                rightArrow.innerHTML = '›';

                const viewport = document.createElement('div');
                viewport.className = 'materials-row-viewport';

                const inner = document.createElement('div');
                inner.className = 'materials-row-inner';

                group.forEach(material => {
                  const card = createMaterialCard(material);
                  inner.appendChild(card);
                });

                viewport.appendChild(inner);
                row.appendChild(leftArrow);
                row.appendChild(viewport);
                row.appendChild(rightArrow);

                // Add scroll indicator for mobile/tablet
                const scrollIndicator = document.createElement('div');
                scrollIndicator.className = 'scroll-indicator';
                row.appendChild(scrollIndicator);

                materialsGrid.appendChild(row);

                initMaterialRowScroll(row);
              }

              setTimeout(() => refreshPageAnimations(), 100);
              // Ensure ScrollTrigger recalculates after dynamic layout
              setTimeout(() => { if (typeof ScrollTrigger !== 'undefined') ScrollTrigger.refresh(); }, 300);
              
              // Equalize heights after rows and arrows are added
              setTimeout(() => equalizeMaterialCards(), 100);
            } else {
                materialsGrid.innerHTML = `<div class="loading">No materials found. Please add materials in Supabase.</div>`;
            }
        }
    } catch (error) {
        console.error('Error loading materials:', error);
        if (materialsGrid) {
            materialsGrid.innerHTML = `<div class="loading error">Error loading materials. Please try again later.</div>`;
        }
    }
}

function initMaterialRowScroll(row) {
    const inner = row.querySelector('.materials-row-inner');
    const leftArrow = row.querySelector('.row-arrow.left');
    const rightArrow = row.querySelector('.row-arrow.right');

    if (!inner || !leftArrow || !rightArrow) return;

    let currentIndex = 0;
    let cardWidth = 0;
    let cardsPerView = 0;
    let totalCards = 0;

    function calculateValues() {
        const cards = inner.querySelectorAll('.material-card');
        totalCards = cards.length;
        
        if (totalCards === 0) {
            return { maxIndex: 0, canScroll: false };
        }

        // SIMPLE FIX: Use getBoundingClientRect for accurate measurements
        const cardRect = cards[0].getBoundingClientRect();
        const innerRect = inner.getBoundingClientRect();
        
        // Card width including margin (use actual rendered width)
        cardWidth = cardRect.width + 30; // gap
        
        // Viewport width
        const viewport = row.querySelector('.materials-row-viewport');
        const viewportRect = viewport ? viewport.getBoundingClientRect() : inner.parentElement.getBoundingClientRect();
        const viewportWidth = viewportRect.width;
        
        // CRITICAL FIX: Handle single card case explicitly
        let cardsPerView;
        
        if (viewportWidth <= 768) {
            // On mobile/tablet, assume 1 card
            cardsPerView = 1;
        } else {
            // On desktop, calculate normally
            cardsPerView = Math.max(1, Math.floor(viewportWidth / cardWidth));
        }
        
        // Maximum index we can scroll to
        const maxIndex = Math.max(0, totalCards - cardsPerView);
        
        return { 
            maxIndex, 
            canScroll: maxIndex > 0,
            cardsPerView: cardsPerView
        };
    }

    function updateArrows() {
        const { maxIndex, cardsPerView } = calculateValues();
        
        // SPECIAL LOGIC FOR SINGLE CARD VIEWPORT
        if (cardsPerView === 1) {
            // When only one card fits, we need to check if we're at the last card
            leftArrow.disabled = currentIndex <= 0;
            rightArrow.disabled = currentIndex >= maxIndex;
        } else {
            leftArrow.disabled = currentIndex <= 0;
            rightArrow.disabled = currentIndex >= maxIndex || maxIndex === 0;
        }
        
        // Visual feedback
        leftArrow.style.opacity = leftArrow.disabled ? '0.5' : '1';
        rightArrow.style.opacity = rightArrow.disabled ? '0.5' : '1';
        
        // Add/remove active class for styling
        leftArrow.classList.toggle('active', !leftArrow.disabled);
        rightArrow.classList.toggle('active', !rightArrow.disabled);
    }

    function scrollToIndex(index) {
        const { maxIndex, cardsPerView } = calculateValues();
        
        // Clamp index within bounds
        currentIndex = Math.max(0, Math.min(index, maxIndex));
        
        // SPECIAL FIX: For single card viewport, ensure perfect alignment
        let translateX = 0;
        
        if (cardsPerView === 1) {
            // When only one card fits, scroll exactly one card width each time
            translateX = -currentIndex * cardWidth;
        } else {
            // Normal multi-card scrolling
            translateX = -currentIndex * cardWidth;
        }
        
        // Animate with GSAP
        if (typeof gsap !== 'undefined') {
            gsap.to(inner, {
                x: translateX,
                duration: 0.4,
                ease: 'power2.out',
                onComplete: () => {
                    // Ensure exact positioning after animation
                    inner.style.transform = `translateX(${translateX}px)`;
                    updateArrows();
                }
            });
        } else {
            // Fallback
            inner.style.transform = `translateX(${translateX}px)`;
            inner.style.transition = 'transform 0.4s ease';
            setTimeout(() => {
                updateArrows();
            }, 400);
        }
        
        updateArrows();
        
        // Log for debugging
        console.log('Scroll debug:', {
            currentIndex,
            maxIndex,
            cardsPerView,
            cardWidth,
            translateX,
            totalCards
        });
    }

    // Right arrow click - scroll to next card
    rightArrow.addEventListener('click', () => {
        const { maxIndex } = calculateValues();
        if (currentIndex < maxIndex) {
            scrollToIndex(currentIndex + 1);
        }
    });

    // Left arrow click - scroll to previous card
    leftArrow.addEventListener('click', () => {
        if (currentIndex > 0) {
            scrollToIndex(currentIndex - 1);
        }
    });

    // Handle window resize
    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            // Recalculate on resize
            const { maxIndex } = calculateValues();
            // Reset current index if it's beyond new maxIndex
            if (currentIndex > maxIndex) {
                currentIndex = maxIndex;
                scrollToIndex(currentIndex);
            } else {
                updateArrows();
            }
        }, 250);
    });

    // Initialize
    function initialize() {
        const { maxIndex, canScroll, cardsPerView } = calculateValues();
        
        // Reset position
        currentIndex = 0;
        inner.style.transform = 'translateX(0)';
        
        // Hide arrows if no scrolling needed
        if (!canScroll) {
            leftArrow.style.display = 'none';
            rightArrow.style.display = 'none';
        } else {
            leftArrow.style.display = '';
            rightArrow.style.display = '';
            
            // Special case for single card viewport
            if (cardsPerView === 1) {
                leftArrow.style.display = '';
                rightArrow.style.display = '';
            }
        }
        
        updateArrows();
    }

    // Initialize on load
    setTimeout(initialize, 150);

    // Recalculate when images load
    const images = inner.querySelectorAll('img');
    if (images.length > 0) {
        Promise.all(Array.from(images).map(img => {
            if (img.complete) return Promise.resolve();
            return new Promise(resolve => {
                img.addEventListener('load', resolve);
                img.addEventListener('error', resolve); // Even if error, continue
            });
        })).then(() => {
            setTimeout(initialize, 100);
        });
    } else {
        setTimeout(initialize, 100);
    }
}

// Create a material card element
function createMaterialCard(material) {
    console.log('Creating material card:', material.name, 'with ID:', material.id);
    
    const card = document.createElement('a');
    card.href = `material.html?id=${material.id}`;
    card.className = 'material-card will-animate';
    
    card.innerHTML = `
        <div class="material-info">
            <img src="${material.image_url || 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=100&h=100&fit=crop'}" 
                 alt="${material.name}" 
                 class="material-image">
            <h3 class="material-name">${material.name}</h3>
            <p class="material-description">${material.description || 'High-quality painting material'}</p>
            <div class="view-materials">
                View Details <i class="fas fa-arrow-right"></i>
            </div>
        </div>
    `;
    
    return card;
}

// Update cart count in header
function updateCartCount() {
    const cart = JSON.parse(localStorage.getItem('peintureLandCart')) || [];
    const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
    
    const cartCountElements = document.querySelectorAll('.cart-count');
    cartCountElements.forEach(element => {
        element.textContent = cartCount;
    });
}

// Add to cart fallback function
function addToCartFallback(product) {
    try {
        const cart = JSON.parse(localStorage.getItem('peintureLandCart')) || [];
        const existingItem = cart.find(item => item.id === product.id);
        
        if (existingItem) {
            existingItem.quantity += 1;
        } else {
            cart.push({
                ...product,
                quantity: 1
            });
        }
        
        localStorage.setItem('peintureLandCart', JSON.stringify(cart));
        
        // Update cart count
        updateCartCount();

        // Animate cart count using GSAP if available
        if (typeof gsap !== 'undefined') {
            const cartCountElement = document.querySelector('.cart-count');
            if (cartCountElement) {
                gsap.to(cartCountElement, {
                    scale: 1.3,
                    duration: 0.2,
                    yoyo: true,
                    repeat: 1,
                    ease: "power2.inOut"
                });
            }
        }
        
        // Show notification
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);
            color: white;
            padding: 15px 25px;
            border-radius: 10px;
            box-shadow: 0 5px 15px rgba(0,0,0,0.2);
            z-index: 10000;
            font-weight: 600;
        `;
        notification.innerHTML = `<i class="fas fa-check-circle"></i> ${product.name} added to cart`;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 3000);
        
    } catch (error) {
        console.error('Error adding to cart:', error);
    }
}

// Export functions for use in other files
window.websiteFunctions = {
    loadBrands,
    updateCartCount,
    createBrandCard,
    equalizeMaterialCards,
    addToCartFallback
};

// Ensure equal heights on page load and when materialsGrid changes
window.addEventListener('load', () => {
    setTimeout(() => equalizeMaterialCards(), 150);
});

(function setupMaterialsObserver() {
    try {
        const grid = document.getElementById('materialsGrid');
        if (!grid) return;

        const observer = new MutationObserver(() => {
            // Defer slightly to allow DOM changes to settle (images/styles)
            setTimeout(() => equalizeMaterialCards(), 80);
        });

        observer.observe(grid, { childList: true, subtree: true });
    } catch (err) {
        // not critical
    }
})();

// Export BRAND_MAP for other pages
window.BRAND_MAP = BRAND_MAP;

// Global JS error logger for safer debugging
window.onerror = function(message, source, lineno, colno, error) {
    try {
        console.error('Global error caught:', message, 'at', source + ':' + lineno + ':' + colno, error || '');
    } catch (e) {
        // ignore
    }
};

/**
 * Material Cards Carousel Controller
 * Controls the precise scrolling behavior for material cards
 */
class MaterialCardsCarousel {
    constructor() {
        this.rows = document.querySelectorAll('.materials-row');
        this.init();
    }
    
    init() {
        this.rows.forEach(row => {
            const viewport = row.querySelector('.materials-row-viewport');
            const inner = row.querySelector('.materials-row-inner');
            const cards = row.querySelectorAll('.material-card');
            const leftArrow = row.querySelector('.row-arrow.left');
            const rightArrow = row.querySelector('.row-arrow.right');
            const scrollIndicator = row.querySelector('.scroll-indicator');
            
            if (!viewport || !inner || cards.length === 0) return;
            
            // Calculate visible cards based on viewport width
            const viewportWidth = viewport.offsetWidth;
            const cardWidth = cards[0].offsetWidth;
            const gap = 30; // From CSS
            const visibleCards = Math.floor(viewportWidth / (cardWidth + gap));
            const totalCards = cards.length;
            
            // Set initial state
            let currentPosition = 0;
            let maxPosition = totalCards - visibleCards;
            
            // Create scroll dots if indicator exists
            if (scrollIndicator && totalCards > visibleCards) {
                this.createScrollDots(scrollIndicator, totalCards, visibleCards);
            }
            
            // Arrow click handlers
            if (leftArrow) {
                leftArrow.addEventListener('click', () => {
                    if (currentPosition > 0) {
                        currentPosition--;
                        this.scrollToPosition(inner, currentPosition, cardWidth, gap);
                        this.updateArrows(leftArrow, rightArrow, currentPosition, maxPosition);
                        this.updateScrollDots(scrollIndicator, currentPosition, visibleCards);
                        this.animateArrow(leftArrow);
                    }
                });
            }
            
            if (rightArrow) {
                rightArrow.addEventListener('click', () => {
                    if (currentPosition < maxPosition) {
                        currentPosition++;
                        this.scrollToPosition(inner, currentPosition, cardWidth, gap);
                        this.updateArrows(leftArrow, rightArrow, currentPosition, maxPosition);
                        this.updateScrollDots(scrollIndicator, currentPosition, visibleCards);
                        this.animateArrow(rightArrow);
                    }
                });
            }
            
            // Touch/swipe support for mobile
            this.setupTouchEvents(viewport, inner, cards, cardWidth, gap, 
                (newPosition) => {
                    currentPosition = newPosition;
                    this.updateArrows(leftArrow, rightArrow, currentPosition, maxPosition);
                    this.updateScrollDots(scrollIndicator, currentPosition, visibleCards);
                });
            
            // Keyboard navigation
            this.setupKeyboardEvents(viewport, leftArrow, rightArrow);
            
            // Update on resize
            window.addEventListener('resize', () => {
                setTimeout(() => {
                    const newViewportWidth = viewport.offsetWidth;
                    const newCardWidth = cards[0].offsetWidth;
                    const newVisibleCards = Math.floor(newViewportWidth / (newCardWidth + gap));
                    const newMaxPosition = totalCards - newVisibleCards;
                    
                    maxPosition = Math.max(0, newMaxPosition);
                    currentPosition = Math.min(currentPosition, maxPosition);
                    
                    this.scrollToPosition(inner, currentPosition, newCardWidth, gap);
                    this.updateArrows(leftArrow, rightArrow, currentPosition, maxPosition);
                    this.updateScrollDots(scrollIndicator, currentPosition, newVisibleCards);
                }, 100);
            });
            
            // Initial update
            this.updateArrows(leftArrow, rightArrow, currentPosition, maxPosition);
            row.setAttribute('data-has-prev', currentPosition > 0 ? 'true' : 'false');
            row.setAttribute('data-has-next', currentPosition < maxPosition ? 'true' : 'false');
        });
    }
    
    scrollToPosition(inner, position, cardWidth, gap) {
        // Ensure exact card alignment
        const translateX = -(position * (cardWidth + gap));
        inner.style.transform = `translateX(${translateX}px)`;
        inner.style.transition = 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)';
    }
    
    updateArrows(leftArrow, rightArrow, currentPosition, maxPosition) {
        if (leftArrow) {
            leftArrow.disabled = currentPosition <= 0;
            leftArrow.parentElement.setAttribute('data-has-prev', currentPosition > 0 ? 'true' : 'false');
        }
        
        if (rightArrow) {
            rightArrow.disabled = currentPosition >= maxPosition;
            rightArrow.parentElement.setAttribute('data-has-next', currentPosition < maxPosition ? 'true' : 'false');
        }
    }
    
    createScrollDots(container, totalCards, visibleCards) {
        container.innerHTML = '';
        const dotsCount = Math.max(1, totalCards - visibleCards + 1);
        
        for (let i = 0; i < dotsCount; i++) {
            const dot = document.createElement('div');
            dot.className = 'scroll-dot';
            if (i === 0) dot.classList.add('active');
            container.appendChild(dot);
        }
    }
    
    updateScrollDots(container, currentPosition, visibleCards) {
        if (!container) return;
        const dots = container.querySelectorAll('.scroll-dot');
        dots.forEach((dot, index) => {
            dot.classList.toggle('active', index === currentPosition);
        });
    }
    
    animateArrow(arrow) {
        arrow.classList.add('click');
        setTimeout(() => arrow.classList.remove('click'), 300);
    }
    
    setupTouchEvents(viewport, inner, cards, cardWidth, gap, onPositionChange) {
        let startX = 0;
        let currentTranslate = 0;
        let prevTranslate = 0;
        let isDragging = false;
        let currentPosition = 0;
        
        viewport.addEventListener('touchstart', (e) => {
            startX = e.touches[0].clientX;
            isDragging = true;
            viewport.classList.add('scrolling');
        });
        
        viewport.addEventListener('touchmove', (e) => {
            if (!isDragging) return;
            e.preventDefault();
            const currentX = e.touches[0].clientX;
            const diff = startX - currentX;
            currentTranslate = prevTranslate - diff;
            
            // Apply resistance at boundaries
            const maxTranslate = (cards.length - 1) * (cardWidth + gap);
            if (currentTranslate > 0) currentTranslate = 0;
            if (currentTranslate < -maxTranslate) currentTranslate = -maxTranslate;
            
            inner.style.transform = `translateX(${currentTranslate}px)`;
        });
        
        viewport.addEventListener('touchend', () => {
            isDragging = false;
            viewport.classList.remove('scrolling');
            prevTranslate = currentTranslate;
            
            // Snap to nearest card
            const snappedPosition = Math.round(-currentTranslate / (cardWidth + gap));
            const maxPosition = cards.length - Math.floor(viewport.offsetWidth / (cardWidth + gap));
            const finalPosition = Math.max(0, Math.min(snappedPosition, maxPosition));
            
            // Animate to snapped position
            currentTranslate = -finalPosition * (cardWidth + gap);
            inner.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
            inner.style.transform = `translateX(${currentTranslate}px)`;
            
            setTimeout(() => {
                inner.style.transition = '';
            }, 300);
            
            currentPosition = finalPosition;
            onPositionChange(currentPosition);
        });
    }
    
    setupKeyboardEvents(viewport, leftArrow, rightArrow) {
        viewport.setAttribute('tabindex', '0');
        viewport.setAttribute('aria-label', 'Material cards carousel. Use left and right arrows to navigate.');
        
        viewport.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft' && leftArrow && !leftArrow.disabled) {
                e.preventDefault();
                leftArrow.click();
            } else if (e.key === 'ArrowRight' && rightArrow && !rightArrow.disabled) {
                e.preventDefault();
                rightArrow.click();
            }
        });
    }
}




// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    const materialCardsCarousel = new MaterialCardsCarousel();
    
    // Export for manual control if needed
    window.materialCardsCarousel = materialCardsCarousel;
});

// Helper to check if single card in viewport
function isSingleCardViewport() {
    const row = document.querySelector('.materials-row');
    if (!row) return false;
    
    const inner = row.querySelector('.materials-row-inner');
    const viewport = row.querySelector('.materials-row-viewport');
    
    if (!inner || !viewport) return false;
    
    const cards = inner.querySelectorAll('.material-card');
    if (cards.length === 0) return false;
    
    const cardWidth = cards[0].offsetWidth;
    const viewportWidth = viewport.offsetWidth;
    
    // Return true if viewport fits less than 1.5 cards (single card view)
    return viewportWidth < (cardWidth * 1.5);
}

// Optional: Add resize listener to handle dynamic changes
window.addEventListener('resize', () => {
    if (isSingleCardViewport()) {
        console.log('Single card viewport detected');
        // Force reinitialization of all rows
        document.querySelectorAll('.materials-row').forEach(row => {
            if (typeof initMaterialRowScroll === 'function') {
                // Reinitialize this row
                setTimeout(() => {
                    // Remove existing event listeners and reinitialize
                    const newRow = row.cloneNode(true);
                    row.parentNode.replaceChild(newRow, row);
                    initMaterialRowScroll(newRow);
                }, 100);
            }
        });
    }
});
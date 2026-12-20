export type TransitionCategory =
  | 'Cinematic Zoom & Pan'
  | 'Dynamic Slides & Swipes'
  | 'Curtains & Split Reveals'
  | '3D Flip & Perspective'
  | 'Flash, Strobe & Beat Cuts'
  | 'Geometric & Iris Wipes'
  | 'Glitch, Scan & Cyber FX'
  | 'Smooth Dissolves & Glows'
  | 'Bounce, Pop & Viral Reels'
  | 'Luxury Split & Collage'
  | 'Neon & Light Leaks'
  | 'Film & Cinema Optics'
  | 'Liquids, Waves & Morph'
  | 'Particles, Confetti & Spark'
  | 'Editorial Grids & Mosaics'
  | 'Speed Ramps & Action Cuts'
  | 'Luxury Gold & Velvet'
  | 'Retro, VHS & Analog'
  | 'Glass, Mirror & Kaleidoscope'
  | 'E-Commerce Deal Hooks';

export interface VideoTransitionSpec {
  id: string;
  label: string;
  category: TransitionCategory;
  categoryBn: string;
}

export const TRANSITION_CATEGORIES: { id: 'ALL' | TransitionCategory; label: string; labelBn: string }[] = [
  { id: 'ALL', label: 'All 1,100 Pro Transitions', labelBn: 'সব ১,১০০টি প্রো ট্রানজিশন' },
  { id: 'Cinematic Zoom & Pan', label: 'Zoom & Pan (10)', labelBn: 'জুম ও প্যান (১০)' },
  { id: 'Dynamic Slides & Swipes', label: 'Slides & Swipes (10)', labelBn: 'স্লাইড ও সোয়াইপ (১০)' },
  { id: 'Curtains & Split Reveals', label: 'Curtains & Splits (10)', labelBn: 'কার্টেন ও স্প্লিট (১০)' },
  { id: '3D Flip & Perspective', label: '3D & Flip (10)', labelBn: 'থ্রিডি ও ফ্লিপ (১০)' },
  { id: 'Flash, Strobe & Beat Cuts', label: 'Flash & Beat (10)', labelBn: 'ফ্ল্যাশ ও বিট (১০)' },
  { id: 'Geometric & Iris Wipes', label: 'Iris & Wipes (10)', labelBn: 'আইরিস ও ওয়াইপ (১০)' },
  { id: 'Glitch, Scan & Cyber FX', label: 'Cyber & Glitch (10)', labelBn: 'সাইবার ও গ্লিচ (১০)' },
  { id: 'Smooth Dissolves & Glows', label: 'Dissolve & Glow (10)', labelBn: 'ডিজলভ ও গ্লো (১০)' },
  { id: 'Bounce, Pop & Viral Reels', label: 'Viral Reels Pop (10)', labelBn: 'ভাইরাল রিলস (১০)' },
  { id: 'Luxury Split & Collage', label: 'Luxury & Collage (10)', labelBn: 'লাক্সারি ও কোলাজ (১০)' },
  { id: 'Neon & Light Leaks', label: 'Neon & Light Leaks (100)', labelBn: 'নিওন ও লাইট লিকস (১০০)' },
  { id: 'Film & Cinema Optics', label: 'Film & Cinema Optics (100)', labelBn: 'ফিল্ম ও সিনেমা অপটিক্স (১০০)' },
  { id: 'Liquids, Waves & Morph', label: 'Liquids, Waves & Morph (100)', labelBn: 'লিকুইড, ওয়েভ ও মর্ফ (১০০)' },
  { id: 'Particles, Confetti & Spark', label: 'Particles & Spark (100)', labelBn: 'পার্টিক্যাল ও স্পার্ক (১০০)' },
  { id: 'Editorial Grids & Mosaics', label: 'Grids & Mosaics (100)', labelBn: 'গ্রিড ও মোজাইক (১০০)' },
  { id: 'Speed Ramps & Action Cuts', label: 'Speed Ramps & Action (100)', labelBn: 'স্পিড র‍্যাম্প ও অ্যাকশন (১০০)' },
  { id: 'Luxury Gold & Velvet', label: 'Luxury Gold & Velvet (100)', labelBn: 'লাক্সারি গোল্ড ও ভেলভেট (১০০)' },
  { id: 'Retro, VHS & Analog', label: 'Retro, VHS & Analog (100)', labelBn: 'রেট্রো, ভিএইচএস ও অ্যানালগ (১০০)' },
  { id: 'Glass, Mirror & Kaleidoscope', label: 'Glass & Kaleidoscope (100)', labelBn: 'গ্লাস ও ক্যালিডোস্কোপ (১০০)' },
  { id: 'E-Commerce Deal Hooks', label: 'E-Commerce Deal Hooks (100)', labelBn: 'ই-কমার্স ডিল হুক (১০০)' }
];

export const VIDEO_TRANSITIONS_100: VideoTransitionSpec[] = [
  // 1. Cinematic Zoom & Pan (10)
  { id: 'ken_burns', label: '01. Ken Burns Pro Zoom & Pan', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'zoom_in_slow', label: '02. Slow Velvet Push-In', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'zoom_out_drift', label: '03. Wide Pull-Out Drift', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'pan_left_cinema', label: '04. Panorama Pan Left', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'pan_right_cinema', label: '05. Panorama Pan Right', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'pan_diagonal_ne', label: '06. Diagonal Track Up-Right', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'pan_diagonal_sw', label: '07. Diagonal Track Down-Left', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'dolly_push_snap', label: '08. Dolly Snap Zoom', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'dolly_pull_reveal', label: '09. Dramatic Macro Pullback', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },
  { id: 'vertigo_pulse', label: '10. Hitchcock Vertigo Pulse', category: 'Cinematic Zoom & Pan', categoryBn: 'সিনেম্যাটিক জুম ও প্যান' },

  // 2. Dynamic Slides & Swipes (10)
  { id: 'slide', label: '11. Dynamic Horizontal Slide Left', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'slide_right', label: '12. Dynamic Horizontal Slide Right', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'slide_up', label: '13. Reels Vertical Swipe Up', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'slide_down', label: '14. Cascade Vertical Slide Down', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'push_left_momentum', label: '15. Momentum Glide Left', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'push_right_momentum', label: '16. Momentum Glide Right', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'push_up_momentum', label: '17. Story Lift Swipe Up', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'push_down_momentum', label: '18. Story Curtain Drop', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'elastic_slide_left', label: '19. Elastic Overshoot Slide', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },
  { id: 'elastic_slide_up', label: '20. Spring-Back Reels Glide', category: 'Dynamic Slides & Swipes', categoryBn: 'ডায়নামিক স্লাইড ও সোয়াইপ' },

  // 3. Curtains & Split Reveals (10)
  { id: 'split_curtain', label: '21. Center Split Curtain Reveal', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'curtain_close_center', label: '22. Pinch Curtain Fold', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'vertical_split_open', label: '23. Horizon Split Expand', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'vertical_split_close', label: '24. Dual Shutter Clamp', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'quad_split_reveal', label: '25. 4-Quadrant Mosaic Open', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'horizon_iris_bar', label: '26. Cinema Letterbox Open', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'venetian_blinds_h', label: '27. Horizontal Venetian Blinds', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'venetian_blinds_v', label: '28. Vertical Louvre Blinds', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'checkerboard_grid', label: '29. 3x3 Checkerboard Matrix', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },
  { id: 'stepped_stair_reveal', label: '30. Stepped Waterfall Strips', category: 'Curtains & Split Reveals', categoryBn: 'কার্টেন ও স্প্লিট রিভিল' },

  // 4. 3D Flip & Perspective (10)
  { id: 'rotate_flip', label: '31. 3D Horizontal Card Flip', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'flip_vertical_3d', label: '32. 3D Vertical Sommersault', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'cube_rotate_left', label: '33. 3D Cube Turn Left', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'cube_rotate_right', label: '34. 3D Cube Turn Right', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'swing_door_left', label: '35. Studio Hinged Door Swing', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'swing_door_right', label: '36. Reverse Gate Swing', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'tumble_zoom', label: '37. Spin & Zoom Vortex', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'spin_360_in', label: '38. 360 Turntable Whip Spin', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'skew_drift_slash', label: '39. High-Speed Skew Tilt', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },
  { id: 'card_deck_toss', label: '40. Shuffle Deck Toss', category: '3D Flip & Perspective', categoryBn: 'থ্রিডি ফ্লিপ ও পারস্পেক্টিভ' },

  // 5. Flash, Strobe & Beat Cuts (10)
  { id: 'flash_strobe', label: '41. Promo Beat Flash Cut', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'gold_flash_pop', label: '42. Luxury Gold Flare Flash', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'neon_strobe_pulse', label: '43. Neon Dual-Beat Strobe', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'camera_shutter_snap', label: '44. DSLR Camera Shutter Snap', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'beat_bump_zoom', label: '45. EDM Bass Beat Zoom', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'heartbeat_double_pop', label: '46. Double Pulse Heartbeat', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'cinema_fade_black', label: '47. Dip To Velvet Black', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'cinema_fade_accent', label: '48. Dip To Brand Accent', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'rgb_prism_pulse', label: '49. Prism Strobe Flash', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },
  { id: 'light_sweep_flare', label: '50. Studio Light Beam Sweep', category: 'Flash, Strobe & Beat Cuts', categoryBn: 'ফ্ল্যাশ, স্ট্রোব ও বিট কাট' },

  // 6. Geometric & Iris Wipes (10)
  { id: 'diagonal_wipe', label: '51. Angled Slash Wipe', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'diagonal_wipe_rev', label: '52. Opposite Corner Slash', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'radial_iris_open', label: '53. Spotlight Circle Iris Open', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'radial_iris_close', label: '54. Spotlight Ring Shrink', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'clock_sweep_cw', label: '55. Clockwise Radar Sweep', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'clock_sweep_ccw', label: '56. Counter-Clock Radar Sweep', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'diamond_burst', label: '57. Diamond Gem Expand', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'star_polygon_mask', label: '58. Starburst Deal Mask', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'wedge_fan_wipe', label: '59. Dual Fan Wedge Open', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },
  { id: 'chevron_arrow_wipe', label: '60. Forward Chevron Arrow', category: 'Geometric & Iris Wipes', categoryBn: 'জিওমেট্রিক ও আইরিস ওয়াইপ' },

  // 7. Glitch, Scan & Cyber FX (10)
  { id: 'cyber_glitch_slice', label: '61. Cyber Glitch Slice Tear', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'vhs_tracking_bar', label: '62. Retro VHS Tracking Ripple', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'matrix_scanline_sweep', label: '63. Matrix Scanline Wipe', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'pixel_strip_drop', label: '64. Digital Ribbon Scatter', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'chromatic_shift_rgb', label: '65. Chromatic Neon Aberration', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'digital_shatter_cut', label: '66. Micro Tile Shatter Switch', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'laser_scan_down', label: '67. Neon Laser Beam Scan', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'synthwave_grid_fade', label: '68. Synthwave Horizon Cut', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'hologram_flicker', label: '69. Sci-Fi Hologram Lock', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },
  { id: 'datamosh_slide', label: '70. Datamosh Streak Glide', category: 'Glitch, Scan & Cyber FX', categoryBn: 'সাইবার ও গ্লিচ এফেক্ট' },

  // 8. Smooth Dissolves & Glows (10)
  { id: 'crossfade', label: '71. Smooth Cinema Crossfade', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'blur_dissolve', label: '72. Dreamy Soft Glow Dissolve', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'bokeh_soft_glow', label: '73. Bokeh Flare Blend', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'silk_veil_wipe', label: '74. Silk Mist Curtain', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'warm_sunset_burn', label: '75. Warm Golden Amber Burn', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'film_burn_flash', label: '76. 35mm Film Overexposure', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'ethereal_halo_fade', label: '77. Soft Halo Bloom Fade', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'frost_crystallize', label: '78. Arctic Glass Mist Swap', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'ripple_wave_fade', label: '79. Liquid Wave Curtain', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },
  { id: 'aurora_tint_blend', label: '80. Aurora Gradient Sweep', category: 'Smooth Dissolves & Glows', categoryBn: 'স্মুথ ডিজলভ ও গ্লো' },

  // 9. Bounce, Pop & Viral Reels (10)
  { id: 'zoom_burst', label: '81. High-Energy Zoom Burst', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'rubber_pop_in', label: '82. Elastic Rubber Pop-In', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'spring_drop_top', label: '83. Bouncy Gravity Drop', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'bounce_up_reels', label: '84. TikTok Snap Bounce Up', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'whip_pan_left', label: '85. Speed Whip Pan Left', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'whip_pan_right', label: '86. Speed Whip Pan Right', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'whip_pan_up', label: '87. Vertical Speed Whip', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'punch_zoom_hit', label: '88. Impact Punch Shake', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'tilt_snap_left', label: '89. Dutch Angle Snap Left', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },
  { id: 'tilt_snap_right', label: '90. Dutch Angle Snap Right', category: 'Bounce, Pop & Viral Reels', categoryBn: 'বাউন্স ও ভাইরাল রিলস' },

  // 10. Luxury Split & Collage (10)
  { id: 'pip_corner_slide', label: '91. Picture-in-Picture Expand', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'dual_compare_wipe', label: '92. Before/After Slider Bar', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'triptych_panel_in', label: '93. 3-Panel Studio Showcase', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'polaroid_drop_stack', label: '94. Editorial Card Stack', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'magazine_cover_flip', label: '95. Lookbook Page Turn', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'ribbon_fold_reveal', label: '96. Luxury Ribbon Unfold', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'corner_peel_curl', label: '97. Diagonal Corner Peel', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'louver_door_sweep', label: '98. Boutique Folding Door', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'floating_card_swap', label: '99. Depth Card Cross-Swap', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' },
  { id: 'showcase_carousel_arc', label: '100. Carousel Arc Glide', category: 'Luxury Split & Collage', categoryBn: 'লাক্সারি স্প্লিট ও কোলাজ' }
];

// ===== 1,000 Additional Parametric Pro Video Transitions (pro_0101 .. pro_1100) =====
interface ProParamProfile {
  engine: number; // 0..19 distinct Canvas 2D transition engines
  dir: number; // 0..3 direction/angle preset
  count: number; // slices / tiles / petals / rays
  zoomAmp: number; // zoom intensity
  tiltAmp: number; // rotation / skew intensity
  flashAlpha: number; // peak flare/flash alpha
  tintHex: string; // atmospheric overlay color
  accentBar: number; // stroke/divider thickness
}

const PRO_FAMILY_SPECS: {
  category: TransitionCategory;
  categoryBn: string;
  prefixes: string[];
  actions: string[];
  tints: string[];
  engines: number[];
}[] = [
  {
    category: 'Neon & Light Leaks',
    categoryBn: 'নিওন ও লাইট লিকস',
    prefixes: ['Prism', 'Laser', 'Solar', 'Cyber', 'Plasma', 'Aurora', 'Electric', 'UV Glow', 'Hologram', 'Neon'],
    actions: ['Flare Sweep', 'Light Leak', 'Arc Flash', 'Beam Cut', 'Pulse Wipe', 'Halo Dissolve', 'Strobe Pop', 'Streak Glide', 'Bloom Reveal', 'Surge Swap'],
    tints: ['#22d3ee', '#e879f9', '#fbbf24', '#34d399', '#fb7185', '#60a5fa', '#a78bfa', '#f97316'],
    engines: [0, 5, 10, 15]
  },
  {
    category: 'Film & Cinema Optics',
    categoryBn: 'ফিল্ম ও সিনেমা অপটিক্স',
    prefixes: ['Anamorphic', 'IMAX', '35mm', 'Shutter', 'Aperture', 'Telephoto', 'Wide Lens', 'Dolly', 'Crane', 'Cinema'],
    actions: ['Bokeh Swap', 'Letterbox Open', 'Iris Pull', 'Rack Focus', 'Pan Drift', 'Zoom Track', 'Reel Roll', 'Matte Cut', 'Gate Wipe', 'Dissolve'],
    tints: ['#fde68a', '#cbd5e1', '#fb923c', '#0f172a', '#94a3b8', '#fcd34d'],
    engines: [1, 6, 11, 16]
  },
  {
    category: 'Liquids, Waves & Morph',
    categoryBn: 'লিকুইড, ওয়েভ ও মর্ফ',
    prefixes: ['Aqua', 'Silk', 'Ripple', 'Ocean', 'Mercury', 'Tide', 'Ink', 'Satin', 'Velour', 'Cloud'],
    actions: ['Wave Curtain', 'Liquid Wipe', 'Flow Morph', 'Crest Sweep', 'Drift Veil', 'Melt Swap', 'Splash Reveal', 'Surge Pan', 'Ribbon Glide', 'Pour Cut'],
    tints: ['#06b6d4', '#38bdf8', '#818cf8', '#2dd4bf', '#bae6fd', '#f472b6'],
    engines: [2, 7, 12, 17]
  },
  {
    category: 'Particles, Confetti & Spark',
    categoryBn: 'পার্টিক্যাল ও স্পার্ক',
    prefixes: ['Diamond', 'Sparkle', 'Starlight', 'Confetti', 'Ember', 'Golden Dust', 'Glitter', 'Firefly', 'Nova', 'Prism'],
    actions: ['Burst Reveal', 'Shower Cut', 'Radial Pop', 'Flash Scatter', 'Meteor Wipe', 'Spark Swap', 'Shimmer Fade', 'Flare Drop', 'Halo Burst', 'Sweep'],
    tints: ['#fde047', '#f59e0b', '#fb7185', '#c084fc', '#67e8f9', '#ffffff'],
    engines: [3, 8, 13, 18]
  },
  {
    category: 'Editorial Grids & Mosaics',
    categoryBn: 'গ্রিড ও মোজাইক',
    prefixes: ['Lookbook', 'Matrix', 'Bauhaus', 'Swiss', 'Mosaic', 'Bento', 'Magazine', 'Gallery', 'Grid', 'Panel'],
    actions: ['Tile Flip', 'Blinds Open', 'Stair Drop', 'Checker Cut', 'Split Slide', 'Column Reveal', 'Row Cascade', 'Quad Expand', 'Shred Wipe', 'Frame Swap'],
    tints: ['#f8fafc', '#10b981', '#0ea5e9', '#f43f5e', '#f59e0b', '#6366f1'],
    engines: [4, 9, 14, 19]
  },
  {
    category: 'Speed Ramps & Action Cuts',
    categoryBn: 'স্পিড র‍্যাম্প ও অ্যাকশন',
    prefixes: ['Hyper', 'Turbo', 'Nitro', 'Sonic', 'Apex', 'Velocity', 'Snap', 'Whip', 'Kinetic', 'Boost'],
    actions: ['Whip Pan', 'Smash Cut', 'Punch Zoom', 'Crash Slide', 'Drop Slam', 'Speed Tilt', 'Jerk Beat', 'Dash Wipe', 'Rocket Pull', 'Shock Swap'],
    tints: ['#ef4444', '#f97316', '#facc15', '#38bdf8', '#a855f7', '#ffffff'],
    engines: [0, 4, 8, 12, 16]
  },
  {
    category: 'Luxury Gold & Velvet',
    categoryBn: 'লাক্সারি গোল্ড ও ভেলভেট',
    prefixes: ['Royal', '24K Gold', 'Champagne', 'Obsidian', 'Emerald', 'Platinum', 'Velvet', 'Boutique', 'Imperial', 'Crown'],
    actions: ['Ribbon Unfold', 'Gilded Wipe', 'Curtain Glide', 'Shimmer Fade', 'Door Open', 'Crest Sweep', 'Card Reveal', 'Halo Cross', 'Foil Flash', 'Aura Swap'],
    tints: ['#eab308', '#fde047', '#d4af37', '#f59e0b', '#fef3c7', '#10b981'],
    engines: [1, 5, 9, 13, 17]
  },
  {
    category: 'Retro, VHS & Analog',
    categoryBn: 'রেট্রো, ভিএইচএস ও অ্যানালগ',
    prefixes: ['VHS', 'Polaroid', 'Super 8', 'Analog', 'CRT', 'Cassette', 'Arcade', 'Synth', 'Lo-Fi', 'Vintage'],
    actions: ['Tracking Tear', 'Scanline Cut', 'Grain Fade', 'Glitch Slice', 'Film Burn', 'Chroma Shift', 'Static Pop', 'Tape Roll', 'Shutter Flip', 'Drift Swap'],
    tints: ['#f43f5e', '#06b6d4', '#fb923c', '#a3e635', '#e879f9', '#fbbf24'],
    engines: [2, 6, 10, 14, 18]
  },
  {
    category: 'Glass, Mirror & Kaleidoscope',
    categoryBn: 'গ্লাস ও ক্যালিডোস্কোপ',
    prefixes: ['Crystal', 'Mirror', 'Facet', 'Frost', 'Glass', 'Prism', 'Chrome', 'Quartz', 'Liquid Glass', 'Lens'],
    actions: ['Split Mirror', 'Reflect Wipe', 'Facet Open', 'Refract Fade', 'Shard Reveal', 'Fold Swap', 'Peel Curl', 'Tilt Turn', 'Radial Bloom', 'Slide Glass'],
    tints: ['#e0f2fe', '#c4b5fd', '#99f6e4', '#ffffff', '#7dd3fc', '#f5d0fe'],
    engines: [3, 7, 11, 15, 19]
  },
  {
    category: 'E-Commerce Deal Hooks',
    categoryBn: 'ই-কমার্স ডিল হুক',
    prefixes: ['Flash Deal', 'Mega Drop', 'Best Seller', 'Hot Pick', 'Eid Promo', 'COD Express', 'VIP Offer', 'Viral Reel', 'Price Crash', 'Hero Launch'],
    actions: ['Zoom Hook', 'Bounce In', 'Split Compare', 'Spotlight Pop', 'Stamp Cut', 'Swipe Reveal', 'Beat Flash', 'Ribbon Drop', 'Card Toss', 'Push Sale'],
    tints: ['#10b981', '#e11d48', '#f59e0b', '#0ea5e9', '#ec4899', '#8b5cf6'],
    engines: [0, 3, 6, 9, 12, 15, 18]
  }
];

const PRO_PARAM_MAP = new Map<string, ProParamProfile>();

const GENERATED_PRO_1000: VideoTransitionSpec[] = [];
let proSeq = 101;
for (let fIdx = 0; fIdx < PRO_FAMILY_SPECS.length; fIdx++) {
  const fam = PRO_FAMILY_SPECS[fIdx];
  for (let pIdx = 0; pIdx < fam.prefixes.length; pIdx++) {
    for (let aIdx = 0; aIdx < fam.actions.length; aIdx++) {
      const id = `pro_${String(proSeq).padStart(4, '0')}`;
      const label = `${proSeq}. ${fam.prefixes[pIdx]} ${fam.actions[aIdx]}`;
      GENERATED_PRO_1000.push({
        id,
        label,
        category: fam.category,
        categoryBn: fam.categoryBn
      });
      PRO_PARAM_MAP.set(id, {
        engine: fam.engines[(pIdx * 3 + aIdx + fIdx) % fam.engines.length],
        dir: (pIdx + aIdx) % 4,
        count: 3 + ((pIdx * 2 + aIdx) % 9),
        zoomAmp: 0.08 + ((pIdx + aIdx * 2) % 7) * 0.055,
        tiltAmp: 0.04 + ((pIdx * 3 + aIdx) % 6) * 0.045,
        flashAlpha: 0.14 + ((pIdx + aIdx) % 6) * 0.075,
        tintHex: fam.tints[(pIdx + aIdx + fIdx) % fam.tints.length],
        accentBar: 2 + ((pIdx + aIdx) % 5) * 1.5
      });
      proSeq += 1;
    }
  }
}

export const VIDEO_TRANSITIONS_PRO: VideoTransitionSpec[] = [
  ...VIDEO_TRANSITIONS_100,
  ...GENERATED_PRO_1000
];

export const TOTAL_TRANSITION_COUNT = VIDEO_TRANSITIONS_PRO.length;

export type TransitionStyle = string;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smoothStep = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t);
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

export interface TransitionDrawContext {
  ctx: CanvasRenderingContext2D;
  px: number;
  cy: number;
  pw: number;
  ph: number;
  currImg: HTMLImageElement;
  nextImg: HTMLImageElement;
  hasMultiple: boolean;
  localT: number;
  easeT: number;
  accentColor: string;
  transitionId: string;
  drawFitImage: (
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
    zoomFactor?: number,
    xShift?: number,
    yShift?: number
  ) => void;
}

export function renderProTransition(p: TransitionDrawContext): void {
  const { ctx, px, cy, pw, ph, currImg, nextImg, hasMultiple, localT, easeT, accentColor, transitionId, drawFitImage } = p;
  const s = smoothStep(easeT);
  const cx = px + pw / 2;
  const mcy = cy + ph / 2;

  // Ambient live motion even on single-image shots + crisp multi-photo transitions
  const safeNext = hasMultiple ? nextImg : currImg;

  switch (transitionId) {
    // ===== 1. Cinematic Zoom & Pan =====
    case 'ken_burns': {
      const zoom = 1 + 0.12 * Math.sin(localT * Math.PI);
      const pan = (localT - 0.5) * 34;
      drawFitImage(currImg, px, cy, pw, ph, zoom, pan, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.05, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'zoom_in_slow': {
      drawFitImage(currImg, px, cy, pw, ph, 1 + localT * 0.18, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'zoom_out_drift': {
      drawFitImage(currImg, px, cy, pw, ph, 1.2 - localT * 0.18, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.15 - s * 0.12, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'pan_left_cinema': {
      drawFitImage(currImg, px, cy, pw, ph, 1.12, (0.5 - localT) * 48, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.12, 24 * (1 - s), 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'pan_right_cinema': {
      drawFitImage(currImg, px, cy, pw, ph, 1.12, (localT - 0.5) * 48, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.12, -24 * (1 - s), 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'pan_diagonal_ne': {
      drawFitImage(currImg, px, cy, pw, ph, 1.14, localT * 34, -localT * 26);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.14, -20 * (1 - s), 20 * (1 - s));
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'pan_diagonal_sw': {
      drawFitImage(currImg, px, cy, pw, ph, 1.14, -localT * 34, localT * 26);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.14, 20 * (1 - s), -20 * (1 - s));
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'dolly_push_snap': {
      drawFitImage(currImg, px, cy, pw, ph, 1 + s * 0.35, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.02 + (1 - s) * 0.25, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'dolly_pull_reveal': {
      drawFitImage(currImg, px, cy, pw, ph, 1.25 - localT * 0.25, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.3 - s * 0.3, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'vertigo_pulse': {
      const pulseZ = 1.08 + Math.sin(localT * Math.PI * 2) * 0.08;
      drawFitImage(currImg, px, cy, pw, ph, pulseZ, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.06, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }

    // ===== 2. Dynamic Slides & Swipes =====
    case 'slide': {
      drawFitImage(currImg, px, cy, pw, ph, 1, -s * pw, 0);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, (1 - s) * pw, 0);
      break;
    }
    case 'slide_right': {
      drawFitImage(currImg, px, cy, pw, ph, 1, s * pw, 0);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, -(1 - s) * pw, 0);
      break;
    }
    case 'slide_up': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, -s * ph);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, 0, (1 - s) * ph);
      break;
    }
    case 'slide_down': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, s * ph);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, 0, -(1 - s) * ph);
      break;
    }
    case 'push_left_momentum': {
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.12, -s * pw * 0.75, 0);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1.08 - s * 0.08, (1 - s) * pw, 0);
      break;
    }
    case 'push_right_momentum': {
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.12, s * pw * 0.75, 0);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1.08 - s * 0.08, -(1 - s) * pw, 0);
      break;
    }
    case 'push_up_momentum': {
      ctx.globalAlpha = 1 - s * 0.35;
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.1, 0, -s * ph * 0.45);
      ctx.globalAlpha = 1;
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, 0, (1 - s) * ph);
      break;
    }
    case 'push_down_momentum': {
      ctx.globalAlpha = 1 - s * 0.35;
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.1, 0, s * ph * 0.45);
      ctx.globalAlpha = 1;
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, 0, -(1 - s) * ph);
      break;
    }
    case 'elastic_slide_left': {
      const eb = easeOutBack(easeT);
      drawFitImage(currImg, px, cy, pw, ph, 1, -eb * pw, 0);
      if (hasMultiple && easeT > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, (1 - eb) * pw, 0);
      break;
    }
    case 'elastic_slide_up': {
      const eb = easeOutBack(easeT);
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, -eb * ph);
      if (hasMultiple && easeT > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, 0, (1 - eb) * ph);
      break;
    }

    // ===== 3. Curtains & Split Reveals =====
    case 'split_curtain': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const hw = (pw / 2) * s;
        ctx.rect(cx - hw, cy, hw * 2, ph);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'curtain_close_center': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const wSide = (pw / 2) * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, wSide, ph);
        ctx.rect(px + pw - wSide, cy, wSide, ph);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'vertical_split_open': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const hh = (ph / 2) * s;
        ctx.rect(px, mcy - hh, pw, hh * 2);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'vertical_split_close': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const hSide = (ph / 2) * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, pw, hSide);
        ctx.rect(px, cy + ph - hSide, pw, hSide);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'quad_split_reveal': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const qw = (pw / 2) * s;
        const qh = (ph / 2) * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, qw, qh);
        ctx.rect(px + pw - qw, cy, qw, qh);
        ctx.rect(px, cy + ph - qh, qw, qh);
        ctx.rect(px + pw - qw, cy + ph - qh, qw, qh);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.03, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'horizon_iris_bar': {
      drawFitImage(currImg, px, cy, pw, ph, 1.04, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const barH = ph * s;
        ctx.rect(px, mcy - barH / 2, pw, barH);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'venetian_blinds_h': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const strips = 8;
        const stripH = ph / strips;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < strips; i++) {
          ctx.rect(px, cy + i * stripH, pw, stripH * s);
        }
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'venetian_blinds_v': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const cols = 8;
        const colW = pw / cols;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < cols; i++) {
          ctx.rect(px + i * colW, cy, colW * s, ph);
        }
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'checkerboard_grid': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const gx = 4;
        const gy = 4;
        const cw = pw / gx;
        const ch = ph / gy;
        ctx.save();
        ctx.beginPath();
        for (let r = 0; r < gy; r++) {
          for (let c = 0; c < gx; c++) {
            const delay = ((r + c) / (gx + gy - 2)) * 0.45;
            const cellT = clamp01((s - delay) / 0.55);
            if (cellT > 0) {
              ctx.rect(px + c * cw + (cw * (1 - cellT)) / 2, cy + r * ch + (ch * (1 - cellT)) / 2, cw * cellT, ch * cellT);
            }
          }
        }
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'stepped_stair_reveal': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const steps = 6;
        const sh = ph / steps;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < steps; i++) {
          const stepT = clamp01((s - i * 0.08) / 0.55);
          ctx.rect(px, cy + i * sh, pw * stepT, sh + 1);
        }
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }

    // ===== 4. 3D Flip & Perspective =====
    case 'rotate_flip': {
      const scaleX = Math.max(0.06, Math.abs(Math.cos(s * Math.PI)));
      ctx.save();
      ctx.translate(cx, mcy);
      ctx.scale(scaleX, 1 - Math.sin(s * Math.PI) * 0.08);
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
      ctx.restore();
      break;
    }
    case 'flip_vertical_3d': {
      const scaleY = Math.max(0.06, Math.abs(Math.cos(s * Math.PI)));
      ctx.save();
      ctx.translate(cx, mcy);
      ctx.scale(1 - Math.sin(s * Math.PI) * 0.08, scaleY);
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
      ctx.restore();
      break;
    }
    case 'cube_rotate_left': {
      const fold = s * pw;
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, cy, pw - fold, ph);
      ctx.clip();
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.1, -fold * 0.5, 0);
      ctx.restore();
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px + pw - fold, cy, fold, ph);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 0.9 + s * 0.1, (pw - fold) * 0.5, 0);
        ctx.restore();
      }
      break;
    }
    case 'cube_rotate_right': {
      const fold = s * pw;
      ctx.save();
      ctx.beginPath();
      ctx.rect(px + fold, cy, pw - fold, ph);
      ctx.clip();
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.1, fold * 0.5, 0);
      ctx.restore();
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, fold, ph);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 0.9 + s * 0.1, -(pw - fold) * 0.5, 0);
        ctx.restore();
      }
      break;
    }
    case 'swing_door_left': {
      drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
      ctx.save();
      ctx.translate(px, mcy);
      ctx.scale(Math.max(0.02, 1 - s), 1 - s * 0.12);
      drawFitImage(currImg, 0, -ph / 2, pw, ph, 1, 0, 0);
      ctx.restore();
      break;
    }
    case 'swing_door_right': {
      drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
      ctx.save();
      ctx.translate(px + pw, mcy);
      ctx.scale(Math.max(0.02, 1 - s), 1 - s * 0.12);
      drawFitImage(currImg, -pw, -ph / 2, pw, ph, 1, 0, 0);
      ctx.restore();
      break;
    }
    case 'tumble_zoom': {
      const angle = s * Math.PI * 0.5;
      if (!hasMultiple || s < 0.5) {
        ctx.save();
        ctx.translate(cx, mcy);
        ctx.rotate(angle);
        ctx.scale(1 - s, 1 - s);
        drawFitImage(currImg, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
        ctx.restore();
      } else {
        const t2 = (s - 0.5) * 2;
        ctx.save();
        ctx.translate(cx, mcy);
        ctx.rotate((1 - t2) * -0.4);
        ctx.scale(t2, t2);
        drawFitImage(safeNext, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'spin_360_in': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.globalAlpha = s;
        ctx.translate(cx, mcy);
        ctx.rotate((1 - s) * Math.PI * 2);
        ctx.scale(0.35 + 0.65 * s, 0.35 + 0.65 * s);
        drawFitImage(safeNext, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'skew_drift_slash': {
      ctx.save();
      ctx.translate(cx, mcy);
      ctx.transform(1, 0, Math.sin(s * Math.PI) * 0.35, 1, 0, 0);
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, -pw / 2, -ph / 2, pw, ph, 1.1, 0, 0);
      ctx.restore();
      break;
    }
    case 'card_deck_toss': {
      drawFitImage(safeNext, px, cy, pw, ph, 0.96 + s * 0.04, 0, 0);
      if (s < 0.98) {
        ctx.save();
        ctx.translate(cx - s * pw * 0.95, mcy - s * 120);
        ctx.rotate(-s * 0.25);
        ctx.globalAlpha = 1 - s * 0.5;
        drawFitImage(currImg, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      break;
    }

    // ===== 5. Flash, Strobe & Beat Cuts =====
    case 'flash_strobe': {
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.04, 0, 0);
      if (s > 0 && s < 0.92) {
        ctx.fillStyle = `rgba(255,255,255,${Math.sin(s * Math.PI) * 0.72})`;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }
    case 'gold_flash_pop': {
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1 + Math.sin(s * Math.PI) * 0.12, 0, 0);
      if (s > 0) {
        ctx.fillStyle = `rgba(251,191,36,${Math.sin(s * Math.PI) * 0.65})`;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }
    case 'neon_strobe_pulse': {
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.05, 0, 0);
      const pulseAlpha = Math.abs(Math.sin(s * Math.PI * 3)) * 0.45 * (s > 0 ? 1 : 0);
      if (pulseAlpha > 0) {
        ctx.fillStyle = `${accentColor}${Math.round(pulseAlpha * 255).toString(16).padStart(2, '0')}`;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }
    case 'camera_shutter_snap': {
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (s > 0 && s < 0.95) {
        const blade = Math.sin(s * Math.PI) * (ph * 0.5);
        ctx.fillStyle = '#09090b';
        ctx.fillRect(px, cy, pw, blade);
        ctx.fillRect(px, cy + ph - blade, pw, blade);
      }
      break;
    }
    case 'beat_bump_zoom': {
      const beat = Math.abs(Math.sin(localT * Math.PI * 4)) * 0.08;
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1 + beat, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1 + beat, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'heartbeat_double_pop': {
      const pop = (Math.sin(s * Math.PI * 4) > 0 ? 0.1 : 0);
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1 + pop, 0, 0);
      break;
    }
    case 'cinema_fade_black': {
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (s > 0) {
        ctx.fillStyle = `rgba(0,0,0,${Math.sin(s * Math.PI)})`;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }
    case 'cinema_fade_accent': {
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (s > 0) {
        ctx.fillStyle = `${accentColor}${Math.round(Math.sin(s * Math.PI) * 230).toString(16).padStart(2, '0')}`;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }
    case 'rgb_prism_pulse': {
      const shift = Math.sin(s * Math.PI) * 18;
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.04, shift, 0);
      if (shift > 1) {
        ctx.globalAlpha = 0.25;
        drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1.04, -shift, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'light_sweep_flare': {
      drawFitImage(currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.globalAlpha = 1;
      }
      if (s > 0) {
        const beamX = px + s * (pw + 180) - 90;
        const beam = ctx.createLinearGradient(beamX - 80, cy, beamX + 80, cy + ph);
        beam.addColorStop(0, 'rgba(255,255,255,0)');
        beam.addColorStop(0.5, 'rgba(255,255,255,0.65)');
        beam.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = beam;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }

    // ===== 6. Geometric & Iris Wipes =====
    case 'diagonal_wipe': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const reach = (pw + ph) * s;
        ctx.moveTo(px, cy);
        ctx.lineTo(px + reach, cy);
        ctx.lineTo(px, cy + reach);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'diagonal_wipe_rev': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const reach = (pw + ph) * s;
        ctx.moveTo(px + pw, cy + ph);
        ctx.lineTo(px + pw - reach, cy + ph);
        ctx.lineTo(px + pw, cy + ph - reach);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'radial_iris_open': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, mcy, Math.hypot(pw, ph) * 0.55 * s, 0, Math.PI * 2);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'radial_iris_close': {
      drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
      if (s < 0.99) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, mcy, Math.hypot(pw, ph) * 0.55 * (1 - s), 0, Math.PI * 2);
        ctx.clip();
        drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'clock_sweep_cw': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, mcy);
        ctx.arc(cx, mcy, Math.hypot(pw, ph), -Math.PI / 2, -Math.PI / 2 + s * Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'clock_sweep_ccw': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, mcy);
        ctx.arc(cx, mcy, Math.hypot(pw, ph), -Math.PI / 2, -Math.PI / 2 - s * Math.PI * 2, true);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'diamond_burst': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const dW = (pw + ph) * 0.75 * s;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, mcy - dW);
        ctx.lineTo(cx + dW, mcy);
        ctx.lineTo(cx, mcy + dW);
        ctx.lineTo(cx - dW, mcy);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.03, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'star_polygon_mask': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const spikes = 8;
        const outerR = Math.hypot(pw, ph) * 0.7 * s;
        const innerR = outerR * 0.55;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const a = (i * Math.PI) / spikes;
          const x = cx + Math.cos(a) * r;
          const y = mcy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'wedge_fan_wipe': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, mcy);
        ctx.arc(cx, mcy, Math.hypot(pw, ph), -s * Math.PI, s * Math.PI);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'chevron_arrow_wipe': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const frontX = px + (pw + 220) * s;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(px - 220, cy);
        ctx.lineTo(frontX - 160, cy);
        ctx.lineTo(frontX, mcy);
        ctx.lineTo(frontX - 160, cy + ph);
        ctx.lineTo(px - 220, cy + ph);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }

    // ===== 7. Glitch, Scan & Cyber FX =====
    case 'cyber_glitch_slice':
    case 'vhs_tracking_bar':
    case 'pixel_strip_drop':
    case 'digital_shatter_cut':
    case 'datamosh_slide': {
      const slices = 10;
      const sh = ph / slices;
      drawFitImage(currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (hasMultiple && s > 0) {
        for (let i = 0; i < slices; i++) {
          const jitter = Math.sin(s * Math.PI * 6 + i * 1.9) * (1 - s) * 42;
          if (s > (i / slices) * 0.65) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(px, cy + i * sh, pw, sh + 1);
            ctx.clip();
            drawFitImage(safeNext, px, cy, pw, ph, 1.02, jitter, 0);
            ctx.restore();
          }
        }
      }
      break;
    }
    case 'matrix_scanline_sweep':
    case 'laser_scan_down':
    case 'synthwave_grid_fade': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const lineY = cy + ph * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, pw, ph * s);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.03, 0, 0);
        ctx.restore();
        ctx.fillStyle = accentColor;
        ctx.fillRect(px, lineY - 3, pw, 6);
      }
      break;
    }
    case 'chromatic_shift_rgb':
    case 'hologram_flicker': {
      const flick = s > 0 ? Math.sin(s * Math.PI * 8) * 16 : 0;
      drawFitImage(hasMultiple && s > 0.45 ? safeNext : currImg, px, cy, pw, ph, 1.03, flick, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = 0.25 * Math.sin(s * Math.PI);
        drawFitImage(safeNext, px, cy, pw, ph, 1.03, -flick * 1.3, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }

    // ===== 8. Smooth Dissolves & Glows =====
    case 'blur_dissolve':
    case 'bokeh_soft_glow':
    case 'warm_sunset_burn':
    case 'film_burn_flash':
    case 'ethereal_halo_fade':
    case 'frost_crystallize':
    case 'aurora_tint_blend': {
      drawFitImage(currImg, px, cy, pw, ph, 1 + s * 0.08, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.06 - s * 0.06, 0, 0);
        ctx.globalAlpha = 1;
      }
      if (s > 0) {
        const glowColor =
          transitionId === 'warm_sunset_burn' || transitionId === 'film_burn_flash'
            ? `rgba(251, 146, 60, ${Math.sin(s * Math.PI) * 0.42})`
            : transitionId === 'frost_crystallize'
            ? `rgba(224, 242, 254, ${Math.sin(s * Math.PI) * 0.42})`
            : `${accentColor}${Math.round(Math.sin(s * Math.PI) * 75).toString(16).padStart(2, '0')}`;
        ctx.fillStyle = glowColor;
        ctx.fillRect(px, cy, pw, ph);
      }
      break;
    }
    case 'silk_veil_wipe':
    case 'ripple_wave_fade': {
      drawFitImage(currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const waveX = px + pw * s;
        ctx.moveTo(px, cy);
        ctx.lineTo(waveX, cy);
        for (let y = 0; y <= ph; y += 24) {
          ctx.lineTo(waveX + Math.sin(y * 0.03 + s * 10) * 28, cy + y);
        }
        ctx.lineTo(px, cy + ph);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }

    // ===== 9. Bounce, Pop & Viral Reels =====
    case 'zoom_burst': {
      const zOut = 1 + s * 0.45;
      ctx.globalAlpha = 1 - s;
      drawFitImage(currImg, px, cy, pw, ph, zOut, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 0.85 + 0.15 * s, 0, 0);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'rubber_pop_in': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && easeT > 0) {
        const eb = easeOutBack(easeT);
        ctx.save();
        ctx.translate(cx, mcy);
        ctx.scale(eb, eb);
        drawFitImage(safeNext, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'spring_drop_top': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && easeT > 0) {
        const eb = easeOutBack(easeT);
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, -(1 - eb) * ph);
      }
      break;
    }
    case 'bounce_up_reels': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && easeT > 0) {
        const eb = easeOutBack(easeT);
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, (1 - eb) * ph);
      }
      break;
    }
    case 'whip_pan_left': {
      const wp = Math.pow(s, 2.2);
      drawFitImage(currImg, px, cy, pw, ph, 1.05, -wp * pw * 1.15, 0);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1.05, (1 - wp) * pw * 1.15, 0);
      break;
    }
    case 'whip_pan_right': {
      const wp = Math.pow(s, 2.2);
      drawFitImage(currImg, px, cy, pw, ph, 1.05, wp * pw * 1.15, 0);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1.05, -(1 - wp) * pw * 1.15, 0);
      break;
    }
    case 'whip_pan_up': {
      const wp = Math.pow(s, 2.2);
      drawFitImage(currImg, px, cy, pw, ph, 1.05, 0, -wp * ph * 1.15);
      if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1.05, 0, (1 - wp) * ph * 1.15);
      break;
    }
    case 'punch_zoom_hit': {
      const shake = s > 0 ? Math.sin(s * Math.PI * 6) * 18 * (1 - s) : 0;
      drawFitImage(hasMultiple && s > 0.45 ? safeNext : currImg, px, cy, pw, ph, 1 + Math.sin(s * Math.PI) * 0.22, shake, shake * 0.5);
      break;
    }
    case 'tilt_snap_left': {
      ctx.save();
      ctx.translate(cx, mcy);
      ctx.rotate(Math.sin(s * Math.PI) * -0.18);
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, -pw / 2, -ph / 2, pw, ph, 1.08, 0, 0);
      ctx.restore();
      break;
    }
    case 'tilt_snap_right': {
      ctx.save();
      ctx.translate(cx, mcy);
      ctx.rotate(Math.sin(s * Math.PI) * 0.18);
      drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, -pw / 2, -ph / 2, pw, ph, 1.08, 0, 0);
      ctx.restore();
      break;
    }

    // ===== 10. Luxury Split & Collage =====
    case 'pip_corner_slide': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const w2 = pw * (0.28 + 0.72 * s);
        const h2 = ph * (0.28 + 0.72 * s);
        ctx.save();
        ctx.beginPath();
        ctx.rect(px + pw - w2, cy + ph - h2, w2, h2);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'dual_compare_wipe': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const splitX = px + pw * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, pw * s, ph);
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
        ctx.fillStyle = accentColor;
        ctx.fillRect(splitX - 3, cy, 6, ph);
      }
      break;
    }
    case 'triptych_panel_in': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const pw3 = pw / 3;
        for (let i = 0; i < 3; i++) {
          const pT = clamp01((s - i * 0.16) / 0.65);
          if (pT > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(px + i * pw3, cy, pw3 + 1, ph * pT);
            ctx.clip();
            drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
            ctx.restore();
          }
        }
      }
      break;
    }
    case 'polaroid_drop_stack': {
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.06, 0, 0);
      if (hasMultiple && easeT > 0) {
        const eb = easeOutBack(easeT);
        ctx.save();
        ctx.translate(cx, mcy - (1 - eb) * ph * 0.6);
        ctx.rotate((1 - eb) * 0.15);
        drawFitImage(safeNext, -pw / 2, -ph / 2, pw, ph, 0.96 + eb * 0.04, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'magazine_cover_flip': {
      drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
      if (s < 0.98) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, cy, pw * (1 - s), ph);
        ctx.clip();
        drawFitImage(currImg, px, cy, pw, ph, 1, -s * 40, 0);
        ctx.restore();
      }
      break;
    }
    case 'ribbon_fold_reveal': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const bands = 5;
        const bw = pw / bands;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < bands; i++) {
          const bT = clamp01((s - i * 0.1) / 0.55);
          const bh = ph * bT;
          ctx.rect(px + i * bw, i % 2 === 0 ? cy : cy + ph - bh, bw + 1, bh);
        }
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'corner_peel_curl': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.save();
        ctx.beginPath();
        const reach = (pw + ph) * s;
        ctx.moveTo(px + pw, cy);
        ctx.lineTo(px + pw - reach, cy);
        ctx.lineTo(px + pw, cy + reach);
        ctx.closePath();
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'louver_door_sweep': {
      drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
      if (hasMultiple && s > 0) {
        const doors = 4;
        const dw = pw / doors;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < doors; i++) {
          ctx.rect(px + i * dw, cy, dw * s, ph);
        }
        ctx.clip();
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.restore();
      }
      break;
    }
    case 'floating_card_swap': {
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.12, -s * 45, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 0.9 + s * 0.1, (1 - s) * 45, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
    case 'showcase_carousel_arc': {
      const arcY = Math.sin(s * Math.PI) * -40;
      drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.1, -s * pw, arcY);
      if (hasMultiple && s > 0) {
        drawFitImage(safeNext, px, cy, pw, ph, 0.9 + s * 0.1, (1 - s) * pw, -arcY);
      }
      break;
    }

    default: {
      const prof = PRO_PARAM_MAP.get(transitionId);
      if (prof) {
        const { engine, dir, count, zoomAmp, tiltAmp, flashAlpha, tintHex, accentBar } = prof;
        const rev = dir % 2 === 1;
        const vertical = dir >= 2;
        const flashEnv = Math.sin(s * Math.PI);
        const dirSign = rev ? -1 : 1;

        switch (engine) {
          case 0: // Kinetic Zoom Whip + Flare
            ctx.globalAlpha = 1 - s * 0.35;
            drawFitImage(currImg, px, cy, pw, ph, 1 + localT * zoomAmp, vertical ? 0 : dirSign * -s * pw * 0.25, vertical ? dirSign * -s * ph * 0.25 : 0);
            if (hasMultiple && s > 0) {
              ctx.globalAlpha = s;
              drawFitImage(safeNext, px, cy, pw, ph, 1 + zoomAmp - s * zoomAmp, vertical ? 0 : dirSign * (1 - s) * pw * 0.3, vertical ? dirSign * (1 - s) * ph * 0.3 : 0);
            }
            ctx.globalAlpha = 1;
            break;
          case 1: // Cinema Letterbox / Aperture Pull
            drawFitImage(currImg, px, cy, pw, ph, 1 + localT * 0.08, 0, 0);
            if (hasMultiple && s > 0) {
              ctx.save();
              ctx.beginPath();
              if (vertical) {
                ctx.rect(px + (pw * (1 - s)) / 2, cy, pw * s, ph);
              } else {
                ctx.rect(px, cy + (ph * (1 - s)) / 2, pw, ph * s);
              }
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1 + (1 - s) * zoomAmp, 0, 0);
              ctx.restore();
            }
            ctx.fillStyle = tintHex;
            ctx.globalAlpha = flashEnv * 0.22;
            ctx.fillRect(px, cy, pw, vertical ? (1 - s) * 18 : ph);
            ctx.globalAlpha = 1;
            break;
          case 2: // Liquid Sine Wave Curtain
            drawFitImage(currImg, px, cy, pw, ph, 1.04, 0, 0);
            if (hasMultiple && s > 0) {
              ctx.save();
              ctx.beginPath();
              if (!vertical) {
                const wx = rev ? px + pw * (1 - s) : px + pw * s;
                ctx.moveTo(rev ? px + pw : px, cy);
                for (let y = 0; y <= ph; y += 20) {
                  ctx.lineTo(wx + Math.sin(y * 0.025 + s * (6 + count)) * (18 + count * 3), cy + y);
                }
                ctx.lineTo(rev ? px + pw : px, cy + ph);
              } else {
                const wy = rev ? cy + ph * (1 - s) : cy + ph * s;
                ctx.moveTo(px, rev ? cy + ph : cy);
                for (let x = 0; x <= pw; x += 20) {
                  ctx.lineTo(px + x, wy + Math.cos(x * 0.025 + s * (6 + count)) * (18 + count * 3));
                }
                ctx.lineTo(px + pw, rev ? cy + ph : cy);
              }
              ctx.closePath();
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.04, 0, 0);
              ctx.restore();
            }
            break;
          case 3: // Radial Starburst / Polygon Iris
            drawFitImage(currImg, px, cy, pw, ph, 1 + s * 0.05, 0, 0);
            if (hasMultiple && s > 0) {
              ctx.save();
              ctx.beginPath();
              const maxR = Math.hypot(pw, ph) * 0.65;
              const pts = Math.max(4, count * 2);
              for (let i = 0; i <= pts; i++) {
                const ang = (i / pts) * Math.PI * 2 + s * (rev ? -1.4 : 1.4);
                const r = maxR * s * (i % 2 === 0 ? 1 : 0.72);
                const vx = cx + Math.cos(ang) * r;
                const vy = mcy + Math.sin(ang) * r;
                if (i === 0) ctx.moveTo(vx, vy);
                else ctx.lineTo(vx, vy);
              }
              ctx.closePath();
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1 + (1 - s) * zoomAmp, 0, 0);
              ctx.restore();
            }
            break;
          case 4: // Multi-Band Venetian Blinds Cascade
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              const bands = Math.max(3, count);
              ctx.save();
              ctx.beginPath();
              for (let i = 0; i < bands; i++) {
                const st = clamp01((s - i * 0.04) / Math.max(0.4, 1 - bands * 0.04));
                if (vertical) {
                  const bh = ph / bands;
                  ctx.rect(px, cy + i * bh, pw * st, bh + 1);
                } else {
                  const bw = pw / bands;
                  ctx.rect(px + i * bw, rev ? cy + ph * (1 - st) : cy, bw + 1, ph * st);
                }
              }
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.03, 0, 0);
              ctx.restore();
            }
            break;
          case 5: // Diagonal Slash Beam Wipe
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              const skew = Math.min(pw, ph) * 0.35;
              const edge = rev ? px + pw + skew - (pw + skew * 2) * s : px - skew + (pw + skew * 2) * s;
              ctx.save();
              ctx.beginPath();
              if (rev) {
                ctx.moveTo(edge, cy);
                ctx.lineTo(px + pw + skew, cy);
                ctx.lineTo(px + pw + skew, cy + ph);
                ctx.lineTo(edge - skew, cy + ph);
              } else {
                ctx.moveTo(px - skew, cy);
                ctx.lineTo(edge, cy);
                ctx.lineTo(edge - skew, cy + ph);
                ctx.lineTo(px - skew, cy + ph);
              }
              ctx.closePath();
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.05, 0, 0);
              ctx.restore();
              ctx.save();
              ctx.strokeStyle = tintHex;
              ctx.lineWidth = accentBar * 1.8;
              ctx.beginPath();
              ctx.moveTo(edge, cy);
              ctx.lineTo(edge - skew, cy + ph);
              ctx.stroke();
              ctx.restore();
            }
            break;
          case 6: // Glitch Slice Tear + RGB Flash
            drawFitImage(s > 0.5 && hasMultiple ? safeNext : currImg, px, cy, pw, ph, 1.04, 0, 0);
            if (s > 0.05 && s < 0.95) {
              const slices = Math.max(4, count + 1);
              const sh = ph / slices;
              for (let i = 0; i < slices; i++) {
                const jitter = Math.sin(i * 4.7 + s * 22) * (1 - Math.abs(s - 0.5) * 2) * 34;
                ctx.save();
                ctx.beginPath();
                ctx.rect(px, cy + i * sh, pw, sh + 1);
                ctx.clip();
                drawFitImage(i % 2 === 0 ? safeNext : currImg, px, cy, pw, ph, 1.05, jitter, 0);
                ctx.restore();
              }
            }
            break;
          case 7: // Elastic Overshoot Card Pop
            drawFitImage(currImg, px, cy, pw, ph, 1 - s * 0.08, 0, 0);
            if (hasMultiple && easeT > 0) {
              const eb = easeOutBack(easeT);
              ctx.save();
              ctx.translate(cx, mcy);
              ctx.rotate((1 - eb) * tiltAmp * dirSign);
              ctx.scale(Math.max(0.05, eb), Math.max(0.05, eb));
              drawFitImage(safeNext, -pw / 2, -ph / 2, pw, ph, 1, 0, 0);
              ctx.restore();
            }
            break;
          case 8: // Spiral Spin Vortex Swap
            ctx.save();
            ctx.translate(cx, mcy);
            ctx.rotate(s * tiltAmp * 6 * dirSign);
            drawFitImage(currImg, -pw / 2, -ph / 2, pw, ph, 1 + s * zoomAmp * 2, 0, 0);
            ctx.restore();
            if (hasMultiple && s > 0) {
              ctx.save();
              ctx.globalAlpha = s;
              ctx.translate(cx, mcy);
              ctx.rotate((1 - s) * -tiltAmp * 6 * dirSign);
              drawFitImage(safeNext, -pw / 2, -ph / 2, pw, ph, 0.78 + s * 0.22, 0, 0);
              ctx.restore();
              ctx.globalAlpha = 1;
            }
            break;
          case 9: // Checkerboard Mosaic Matrix
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              const cols = Math.min(6, Math.max(2, count));
              const rows = Math.min(5, Math.max(2, Math.round(count * 0.75)));
              const tw = pw / cols;
              const th = ph / rows;
              ctx.save();
              ctx.beginPath();
              for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                  const delay = ((r + c) / (rows + cols)) * 0.45;
                  const ct = clamp01((s - delay) / 0.55);
                  if (ct > 0) {
                    const rw = tw * ct + 1;
                    const rh = th * ct + 1;
                    ctx.rect(px + c * tw + (tw - rw) / 2, cy + r * th + (th - rh) / 2, rw, rh);
                  }
                }
              }
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
              ctx.restore();
            }
            break;
          case 10: // Dual Glow Crossfade + Horizontal Sweep Beam
            drawFitImage(currImg, px, cy, pw, ph, 1 + s * zoomAmp, 0, 0);
            if (hasMultiple && s > 0) {
              ctx.globalAlpha = s;
              drawFitImage(safeNext, px, cy, pw, ph, 1.08 - s * 0.08, 0, 0);
              ctx.globalAlpha = 1;
            }
            {
              const bx = px + pw * s;
              const beam = ctx.createLinearGradient(bx - 70, cy, bx + 70, cy);
              beam.addColorStop(0, 'rgba(255,255,255,0)');
              beam.addColorStop(0.5, tintHex);
              beam.addColorStop(1, 'rgba(255,255,255,0)');
              ctx.save();
              ctx.globalAlpha = flashEnv * 0.55;
              ctx.fillStyle = beam;
              ctx.fillRect(px, cy, pw, ph);
              ctx.restore();
            }
            break;
          case 11: // 3D Horizontal/Vertical Flip Card
            {
              const scaleAxis = Math.abs(Math.cos(s * Math.PI));
              const showNext = hasMultiple && s >= 0.5;
              ctx.save();
              ctx.translate(cx, mcy);
              if (vertical) ctx.scale(1, Math.max(0.04, scaleAxis));
              else ctx.scale(Math.max(0.04, scaleAxis), 1);
              drawFitImage(showNext ? safeNext : currImg, -pw / 2, -ph / 2, pw, ph, 1.03, 0, 0);
              ctx.restore();
            }
            break;
          case 12: // Push Momentum Slide with Elastic Bounce
            {
              const pE = easeOutBack(s);
              if (vertical) {
                drawFitImage(currImg, px, cy, pw, ph, 1, 0, dirSign * -s * ph);
                if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, 0, dirSign * (1 - pE) * ph);
              } else {
                drawFitImage(currImg, px, cy, pw, ph, 1, dirSign * -s * pw, 0);
                if (hasMultiple && s > 0) drawFitImage(safeNext, px, cy, pw, ph, 1, dirSign * (1 - pE) * pw, 0);
              }
            }
            break;
          case 13: // Clockwise / Counter-Clockwise Radar Sweep
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              ctx.save();
              ctx.beginPath();
              ctx.moveTo(cx, mcy);
              const startA = -Math.PI / 2;
              const endA = startA + dirSign * Math.PI * 2 * s;
              ctx.arc(cx, mcy, Math.hypot(pw, ph), startA, endA, rev);
              ctx.closePath();
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
              ctx.restore();
            }
            break;
          case 14: // Center Split Curtain Reveal + Accent Bar
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              ctx.save();
              ctx.beginPath();
              if (vertical) {
                const hh = (ph * s) / 2;
                ctx.rect(px, mcy - hh, pw, hh * 2);
              } else {
                const hw = (pw * s) / 2;
                ctx.rect(cx - hw, cy, hw * 2, ph);
              }
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.04 - s * 0.04, 0, 0);
              ctx.restore();
              ctx.fillStyle = tintHex;
              if (vertical) {
                ctx.fillRect(px, mcy - (ph * s) / 2 - accentBar / 2, pw, accentBar);
                ctx.fillRect(px, mcy + (ph * s) / 2 - accentBar / 2, pw, accentBar);
              } else {
                ctx.fillRect(cx - (pw * s) / 2 - accentBar / 2, cy, accentBar, ph);
                ctx.fillRect(cx + (pw * s) / 2 - accentBar / 2, cy, accentBar, ph);
              }
            }
            break;
          case 15: // Circular Spotlight Expand + Glowing Ring
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              const r = Math.hypot(pw, ph) * 0.58 * s;
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, mcy, r, 0, Math.PI * 2);
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1 + (1 - s) * 0.1, 0, 0);
              ctx.restore();
              ctx.save();
              ctx.strokeStyle = tintHex;
              ctx.lineWidth = accentBar * 1.6;
              ctx.globalAlpha = flashEnv;
              ctx.beginPath();
              ctx.arc(cx, mcy, r, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
            break;
          case 16: // Beat Punch Shake + Quick Cut
            {
              const shake = s > 0 ? Math.sin(s * Math.PI * (4 + count)) * 16 * (1 - s) : 0;
              drawFitImage(hasMultiple && s > 0.45 ? safeNext : currImg, px, cy, pw, ph, 1 + flashEnv * zoomAmp * 1.5, shake * dirSign, shake * 0.45);
            }
            break;
          case 17: // Corner Peel Diagonal Unfold
            drawFitImage(currImg, px, cy, pw, ph, 1, 0, 0);
            if (hasMultiple && s > 0) {
              const reach = (pw + ph) * s * 1.05;
              ctx.save();
              ctx.beginPath();
              if (rev) {
                ctx.moveTo(px, cy + ph);
                ctx.lineTo(px + reach, cy + ph);
                ctx.lineTo(px, cy + ph - reach);
              } else {
                ctx.moveTo(px + pw, cy);
                ctx.lineTo(px + pw - reach, cy);
                ctx.lineTo(px + pw, cy + reach);
              }
              ctx.closePath();
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
              ctx.restore();
            }
            break;
          case 18: // Spark Flash Strobe Cut
            drawFitImage(hasMultiple && s > 0.5 ? safeNext : currImg, px, cy, pw, ph, 1 + Math.abs(s - 0.5) * 0.14, 0, 0);
            if (flashEnv > 0.15) {
              ctx.save();
              ctx.fillStyle = tintHex;
              ctx.globalAlpha = Math.pow(flashEnv, 2) * Math.min(0.85, flashAlpha + 0.35);
              ctx.fillRect(px, cy, pw, ph);
              ctx.restore();
            }
            break;
          default: // Kaleidoscope Mirror Split
            drawFitImage(currImg, px, cy, pw, ph, 1 + s * 0.08, 0, 0);
            if (hasMultiple && s > 0) {
              const quads = 2;
              const qw = pw / quads;
              const qh = ph / quads;
              ctx.save();
              ctx.beginPath();
              for (let r = 0; r < quads; r++) {
                for (let c = 0; c < quads; c++) {
                  const rx = px + c * qw;
                  const ry = cy + r * qh;
                  ctx.rect(rx + (1 - s) * (c === 0 ? 0 : qw), ry + (1 - s) * (r === 0 ? 0 : qh), qw * s + 1, qh * s + 1);
                }
              }
              ctx.clip();
              drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
              ctx.restore();
            }
            break;
        }

        // Subtle atmospheric color wash for rich studio differentiation
        if (s > 0.05 && s < 0.95 && engine !== 10 && engine !== 18) {
          ctx.save();
          ctx.fillStyle = tintHex;
          ctx.globalAlpha = flashEnv * Math.min(0.28, flashAlpha);
          ctx.fillRect(px, cy, pw, ph);
          ctx.restore();
        }
        return;
      }

      // Smooth Cinema Crossfade fallback
      drawFitImage(currImg, px, cy, pw, ph, 1.02, 0, 0);
      if (hasMultiple && s > 0) {
        ctx.globalAlpha = s;
        drawFitImage(safeNext, px, cy, pw, ph, 1.02, 0, 0);
        ctx.globalAlpha = 1;
      }
      break;
    }
  }
}

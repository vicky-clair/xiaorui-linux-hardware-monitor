{-# LANGUAGE OverloadedStrings #-}

-- | 线性回归斜率趋势识别模块（纯函数）：按指标量纲判定上升、稳定、下降或样本不足状态。
module Health.Trends
  ( computeTrend
  ) where

import Health.Protocol (HistoryPoint (..), ReadingQuality (..), TrendDirection (..))

-- | Computes linear trend direction over valid historical values with metric-aware thresholds.
-- Requires at least 3 valid points; returns TrendInsufficientData otherwise.
-- - temperature (°C): absolute slope > 0.5 °C/sample
-- - percentage metrics (%): absolute slope > 2.0 %/sample
-- - other large-scale metrics (Hz, bytes, etc.): relative slope > 5% of baseline mean per sample
computeTrend :: [HistoryPoint] -> TrendDirection
computeTrend pts =
  let validPts = [(hpMetric hp, v) | hp <- pts, hpQuality hp == QualityValid, Just v <- [hpValue hp]]
      vals = map snd validPts
      metric = case validPts of
        ((m, _) : _) -> m
        [] -> ""
      n = length vals
   in if n < 3
        then TrendInsufficientData
        else
          let xs = [0 .. fromIntegral (n - 1) :: Double]
              meanX = sum xs / fromIntegral n
              meanY = sum vals / fromIntegral n
              num = sum $ zipWith (\x y -> (x - meanX) * (y - meanY)) xs vals
              den = sum $ map (\x -> (x - meanX) ^ (2 :: Int)) xs
              slope = if den == 0 then 0 else num / den
              threshold = case metric of
                "temperature" -> 0.5
                "utilization" -> 2.0
                "usage_percent" -> 2.0
                "memory_usage_percent" -> 2.0
                _ -> max 1.0 (abs meanY) * 0.05
           in if slope > threshold
                then TrendRising
                else
                  if slope < (-threshold)
                    then TrendFalling
                    else TrendStable
